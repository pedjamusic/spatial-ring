import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { missingAccessories } from '../src/lib/accessories.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;

const TRUSSES = 6;
const MORE_TRUSSES = 8;
const COUPLERS_PER_TRUSS = 4;
const SHORT_TRUSSES = 2;
const COUPLERS_PER_SHORT_TRUSS = 2;
const COUPLERS_FOR_TRUSSES = TRUSSES * COUPLERS_PER_TRUSS; // 24
const COUPLERS_FOR_BOTH = COUPLERS_FOR_TRUSSES + SHORT_TRUSSES * COUPLERS_PER_SHORT_TRUSS; // 28
const SPLIT_TRUSSES = 2; // TRUSSES listed as two lines: SPLIT_TRUSSES and the rest
const SOME_COUPLERS = 10;
const EXTRA_COUPLERS = 3;
const FLOOR_PIECES = 17;
const ONE_CRATE = 1;
const TWO_CRATES = 2;
const BOLTS_PER_COUPLER = 2;

// Order and shape are easier to pin down without a database.
describe('missingAccessories', () => {
  const asset = (id, name) => ({ id, name, make: null, model: null });
  const rule = (item, accessory, quantity, oncePerEvent = false) => ({
    assetId: item.id,
    quantity,
    oncePerEvent,
    asset: item,
    accessory: { ...accessory, categoryId: null },
  });

  it('returns only the summary fields, sorted by name (2m before 10m) and then id', () => {
    const items = [asset('b', 'Same'), asset('a', 'Same')];
    const accessories = [asset('z', 'Cable 2m'), asset('y', 'Cable 10m'), asset('x', 'Cable 2m')];
    const lines = items.map((item) => ({ categoryId: null, assetId: item.id, quantity: 1 }));
    const rules = accessories.flatMap((accessory) => items.map((item) => rule(item, accessory, 1)));

    const result = missingAccessories({ lines, rules, categories: [] });

    expect(result.map((entry) => entry.asset.id)).toEqual(['x', 'z', 'y']);
    expect(result[0].asset).toEqual({ id: 'x', name: 'Cable 2m', make: null, model: null });
    expect(result[0].neededFor).toEqual([
      { id: 'a', name: 'Same', make: null, model: null },
      { id: 'b', name: 'Same', make: null, model: null },
    ]);
  });

  describe('category lines', () => {
    const LAMPS = 10;
    const lamp = asset('lamp', 'Lamp');
    const categories = [{ id: 'cable', parentId: null }, { id: 'dmx', parentId: 'cable' }];
    const lampLine = { categoryId: null, assetId: lamp.id, quantity: LAMPS };
    const anyOf = (categoryId) => ({ categoryId, assetId: null, quantity: LAMPS });
    const perLamp = (id, categoryId) => {
      const perPiece = rule(lamp, asset(id, id), 1);
      return { ...perPiece, accessory: { ...perPiece.accessory, categoryId } };
    };
    const missing = (lines, rules) =>
      missingAccessories({ lines: [lampLine, ...lines], rules, categories })
        .map((entry) => [entry.asset.id, entry.quantity]);

    it('counts each unit once when two accessories share the category', () => {
      const rules = [perLamp('3-pin', 'dmx'), perLamp('5-pin', 'dmx')];

      expect(missing([anyOf('dmx')], rules)).toEqual([['5-pin', LAMPS]]);
      expect(missing([anyOf('dmx'), anyOf('dmx')], rules)).toEqual([]);
    });

    it('uses the narrowest category first, whatever the order of the lines', () => {
      const rules = [perLamp('3-pin', 'dmx'), perLamp('Power', 'cable')];

      expect(missing([anyOf('cable'), anyOf('dmx')], rules)).toEqual([]);
    });
  });
});

describe('Accessories on GET requirements', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { events: [], assets: [], categories: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Events first: their lines RESTRICT the gear. Then rules, which RESTRICT the accessory, and
  // categories children first.
  afterEach(async () => {
    await prisma.event.deleteMany({ where: { id: { in: created.events } } });
    await prisma.accessoryRule.deleteMany({ where: { assetId: { in: created.assets } } });
    await prisma.asset.deleteMany({ where: { id: { in: created.assets } } });
    for (const id of created.categories.toReversed()) await prisma.assetCategory.delete({ where: { id } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const requirementsUrl = (eventId) => `/api/events/${eventId}/requirements`;

  async function makeEvent() {
    // No dates: suggesting and adding reserve nothing, so they must not need a gear window.
    const event = await prisma.event.create({ data: { name: unique('Accessory event') } });
    created.events.push(event.id);
    return event;
  }

  async function makeAsset(categoryId) {
    const asset = await prisma.asset.create({ data: { name: unique('Accessory asset'), categoryId } });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeCategory(parentId) {
    const category = await prisma.assetCategory.create({ data: { name: unique('Accessory category'), parentId } });
    created.categories.push(category.id);
    return category;
  }

  const makeRule = (item, accessory, quantity, oncePerEvent = false) =>
    prisma.accessoryRule.create({ data: { assetId: item.id, accessoryId: accessory.id, quantity, oncePerEvent } });

  const listAsset = (event, asset, quantity) =>
    prisma.eventRequirement.create({ data: { eventId: event.id, assetId: asset.id, quantity } });

  const listCategory = (event, category, quantity) =>
    prisma.eventRequirement.create({ data: { eventId: event.id, categoryId: category.id, quantity } });

  async function accessoriesOf(event) {
    const response = await request(app).get(requirementsUrl(event.id)).set(auth);
    expect(response.status).toBe(HTTP_OK);
    return response.body.accessories;
  }

  const summary = ({ id, name, make, model }) => ({ id, name, make, model });
  // [accessory id, missing quantity] pairs, order-independent: ordering has its own test above.
  const amounts = async (event) =>
    Object.fromEntries((await accessoriesOf(event)).map((entry) => [entry.asset.id, entry.quantity]));

  // An event with TRUSSES of a truss that takes COUPLERS_PER_TRUSS couplers each.
  async function trussShow({ couplerCategoryId } = {}) {
    const event = await makeEvent();
    const truss = await makeAsset();
    const coupler = await makeAsset(couplerCategoryId);
    await makeRule(truss, coupler, COUPLERS_PER_TRUSS);
    const line = await listAsset(event, truss, TRUSSES);
    return { event, truss, coupler, line };
  }

  it('suggests the amount per piece, with the items it is needed for', async () => {
    const { event, truss, coupler } = await trussShow();

    expect(await accessoriesOf(event)).toEqual([
      { asset: summary(coupler), quantity: COUPLERS_FOR_TRUSSES, neededFor: [summary(truss)] },
    ]);
  });

  it('is [] when no rule matches', async () => {
    const event = await makeEvent();
    await listAsset(event, await makeAsset(), TRUSSES);

    expect(await accessoriesOf(event)).toEqual([]);
  });

  it('suggests a once-per-event accessory once, however many pieces', async () => {
    const event = await makeEvent();
    const floor = await makeAsset();
    const crate = await makeAsset();
    await makeRule(floor, crate, ONE_CRATE, true);
    await listAsset(event, floor, FLOOR_PIECES);

    expect(await amounts(event)).toEqual({ [crate.id]: ONE_CRATE });
  });

  it('takes the larger of two once-per-event amounts, not their sum', async () => {
    const event = await makeEvent();
    const [full, half, crate] = [await makeAsset(), await makeAsset(), await makeAsset()];
    await makeRule(full, crate, TWO_CRATES, true);
    await makeRule(half, crate, ONE_CRATE, true);
    await listAsset(event, full, FLOOR_PIECES);
    await listAsset(event, half, ONE_CRATE);

    const [entry, ...others] = await accessoriesOf(event);

    expect(others).toEqual([]);
    expect(entry.quantity).toBe(TWO_CRATES);
    expect(entry.neededFor.map((item) => item.id).sort()).toEqual([full.id, half.id].sort());
  });

  it('adds up per-piece amounts from two items', async () => {
    const { event, coupler } = await trussShow();
    const short = await makeAsset();
    await makeRule(short, coupler, COUPLERS_PER_SHORT_TRUSS);
    await listAsset(event, short, SHORT_TRUSSES);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_BOTH });
  });

  it('adds up two lines of the same item', async () => {
    const event = await makeEvent();
    const truss = await makeAsset();
    const coupler = await makeAsset();
    await makeRule(truss, coupler, COUPLERS_PER_TRUSS);
    await listAsset(event, truss, SPLIT_TRUSSES);
    await listAsset(event, truss, TRUSSES - SPLIT_TRUSSES);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES });
  });

  it('suggests only the difference when the accessory is partly listed', async () => {
    const { event, coupler } = await trussShow();
    await listAsset(event, coupler, SOME_COUPLERS);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES - SOME_COUPLERS });
  });

  it.each([
    ['fully listed', COUPLERS_FOR_TRUSSES],
    ['listed over the need', COUPLERS_FOR_TRUSSES + EXTRA_COUPLERS],
  ])('suggests nothing when the accessory is %s', async (_, quantity) => {
    const { event, coupler } = await trussShow();
    await listAsset(event, coupler, quantity);

    expect(await accessoriesOf(event)).toEqual([]);
  });

  it("counts a category line of a parent of the accessory's category", async () => {
    const hardware = await makeCategory();
    const clamps = await makeCategory(hardware.id);
    const { event, coupler } = await trussShow({ couplerCategoryId: clamps.id });
    await listCategory(event, hardware, SOME_COUPLERS);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES - SOME_COUPLERS });
  });

  it('ignores a category line of another category', async () => {
    const clamps = await makeCategory();
    const cables = await makeCategory();
    const { event, coupler } = await trussShow({ couplerCategoryId: clamps.id });
    await listCategory(event, cables, SOME_COUPLERS);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES });
  });

  it('counts no category line for an accessory without a category', async () => {
    const clamps = await makeCategory();
    const { event, coupler } = await trussShow();
    await listCategory(event, clamps, SOME_COUPLERS);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES });
  });

  it('triggers nothing from a category line that holds the main item', async () => {
    const rigging = await makeCategory();
    const event = await makeEvent();
    const truss = await makeAsset(rigging.id);
    await makeRule(truss, await makeAsset(), COUPLERS_PER_TRUSS);
    await listCategory(event, rigging, TRUSSES);

    expect(await accessoriesOf(event)).toEqual([]);
  });

  it("suggests an accessory's own accessory once the accessory is added", async () => {
    const { event, coupler } = await trussShow();
    const bolt = await makeAsset();
    await makeRule(coupler, bolt, BOLTS_PER_COUPLER);
    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES });

    // The same request the Add button sends.
    const added = await request(app)
      .post(requirementsUrl(event.id))
      .set(auth)
      .send({ assetId: coupler.id, quantity: COUPLERS_FOR_TRUSSES });
    expect(added.status).toBe(HTTP_CREATED);

    expect(await amounts(event)).toEqual({ [bolt.id]: COUPLERS_FOR_TRUSSES * BOLTS_PER_COUPLER });
  });

  it('offers the difference when the main line is raised, and leaves the accessory when it is deleted', async () => {
    const { event, coupler, line } = await trussShow();
    const accessoryLine = await listAsset(event, coupler, COUPLERS_FOR_TRUSSES);
    const lineUrl = `${requirementsUrl(event.id)}/${line.id}`;

    const raised = await request(app).put(lineUrl).set(auth).send({ quantity: MORE_TRUSSES });
    expect(raised.status).toBe(HTTP_OK);
    expect(await amounts(event)).toEqual({
      [coupler.id]: MORE_TRUSSES * COUPLERS_PER_TRUSS - COUPLERS_FOR_TRUSSES,
    });

    const deleted = await request(app).delete(lineUrl).set(auth);
    expect(deleted.status).toBe(HTTP_NO_CONTENT);
    const response = await request(app).get(requirementsUrl(event.id)).set(auth);
    expect(response.body.accessories).toEqual([]);
    expect(response.body.data).toEqual([
      expect.objectContaining({ id: accessoryLine.id, quantity: COUPLERS_FOR_TRUSSES }),
    ]);
  });

  it("does not count another event's lines", async () => {
    const { event, truss, coupler } = await trussShow();
    const other = await makeEvent();
    await listAsset(other, truss, SHORT_TRUSSES);
    await listAsset(other, coupler, SOME_COUPLERS);

    expect(await amounts(event)).toEqual({ [coupler.id]: COUPLERS_FOR_TRUSSES });
  });
});
