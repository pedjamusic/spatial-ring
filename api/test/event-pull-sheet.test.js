import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const UNKNOWN_ID = 'does-not-exist';
const TESTER_EMAIL = 'tester@example.com';
const STOCK = 20;
const SMALL_STOCK = 2;
const EARLY_VISIT = 1;
const LATE_VISIT = 2;
// June 2027, whole days at 00:00 UTC.
const day = (n) => new Date(Date.UTC(2027, 5, n));
const SHOW_DATES = { startsAt: day(10), endsAt: day(12) };
const NO_DATES = {};

describe('Event pull sheet API', () => {
  let auth;
  let testerId;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { events: [], assets: [], categories: [], warehouses: [] };

  beforeAll(async () => {
    auth = await login();
    ({ id: testerId } = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } }));
  });

  // Children first: the foreign keys are RESTRICT. Lines and reservations go with their event (cascade).
  afterEach(async () => {
    const { events, assets, categories, warehouses } = created;
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.asset.deleteMany({ where: { id: { in: assets } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: warehouses } } });
    // Deepest first: categories are created parent before child.
    for (const id of [...categories].reverse()) await prisma.assetCategory.delete({ where: { id } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const getSheet = (eventId) => request(app).get(`/api/events/${eventId}/pull-sheet`).set(auth);

  async function makeEvent(dates = SHOW_DATES) {
    const event = await prisma.event.create({ data: { name: unique('Pull event'), ...dates } });
    created.events.push(event.id);
    return event;
  }

  async function makeCategory(parentId = null) {
    const category = await prisma.assetCategory.create({ data: { name: unique('Pull category'), parentId } });
    created.categories.push(category.id);
    return category;
  }

  async function makeStorage(name, visitOrder) {
    const storage = await prisma.warehouse.create({ data: { name, visitOrder } });
    created.warehouses.push(storage.id);
    return storage;
  }

  async function makeAsset(data = {}) {
    const asset = await prisma.asset.create({ data: { name: unique('Pull asset'), quantity: STOCK, ...data } });
    created.assets.push(asset.id);
    return asset;
  }

  // fills: [[asset, units]]. createdById is required by the schema.
  function makeLine(eventId, data, quantity, fills = []) {
    return prisma.eventRequirement.create({
      data: {
        eventId,
        quantity,
        ...data,
        reservations: {
          create: fills.map(([asset, units]) => ({ assetId: asset.id, quantity: units, createdById: testerId })),
        },
      },
    });
  }

  const reserve = (eventId, asset, units) => makeLine(eventId, { assetId: asset.id }, units, [[asset, units]]);
  const summary = ({ id, name, make, model }) => ({ id, name, make, model });
  const itemsOf = (body) => body.storages.flatMap((storage) => storage.items);
  const itemFor = (body, asset) => itemsOf(body).find((item) => item.id === asset.id);

  it('orders storages by visit order then natural name, unknown last, and shelves naturally, blank last', async () => {
    const run = unique('Storage');
    // Name order disagrees with visit order; "2" and "10" share a visit order.
    const late10 = await makeStorage(`${run} A10`, LATE_VISIT);
    const late2 = await makeStorage(`${run} A2`, LATE_VISIT);
    const early = await makeStorage(`${run} Z`, EARLY_VISIT);
    const untouched = await makeStorage(`${run} unused`, EARLY_VISIT);
    await makeAsset({ restingLocationId: untouched.id });

    const at = (storage, shelf, name) => makeAsset({ name: unique(name), shelf, restingLocationId: storage?.id });
    // Names run against the shelf order, so sorting by name alone would fail.
    const noShelf = await at(early, null, 'a');
    const blankShelf = await at(early, '  ', 'b');
    const shelf10 = await at(early, 'B10', 'c');
    const shelf2Second = await at(early, 'B2', 'e');
    const shelf2First = await at(early, 'b2', 'd');
    // C1 and Č1 are two shelves: neither may split the other's items.
    const plainFirst = await at(early, 'C1', 'i');
    const accented = await at(early, 'Č1', 'j');
    const plainSecond = await at(early, 'C1', 'k');
    const inLate2 = await at(late2, 'A1', 'f');
    const inLate10 = await at(late10, 'A1', 'g');
    const homeless = await at(null, 'A1', 'h');

    const event = await makeEvent();
    const reserved = [
      homeless, inLate10, noShelf, shelf10, accented, inLate2, shelf2Second, plainSecond, blankShelf, shelf2First, plainFirst,
    ];
    for (const asset of reserved) await reserve(event.id, asset, 1);

    const response = await getSheet(event.id);
    expect(response.status).toBe(HTTP_OK);
    expect(response.body.storages.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: early.id, name: early.name },
      { id: late2.id, name: late2.name },
      { id: late10.id, name: late10.name },
      { id: null, name: null },
    ]);
    expect(response.body.storages[0].items.map((i) => [i.id, i.shelf])).toEqual([
      [shelf2First.id, 'b2'],
      [shelf2Second.id, 'B2'],
      [shelf10.id, 'B10'],
      [plainFirst.id, 'C1'],
      [plainSecond.id, 'C1'],
      [accented.id, 'Č1'],
      [noShelf.id, null],
      [blankShelf.id, null],
    ]);
    expect(response.body.storages.at(-1).items.map((i) => i.id)).toEqual([homeless.id]);
  });

  it('merges an asset across lines, names departments and reports substitutes on asset lines only', async () => {
    const department = await makeCategory();
    const middle = await makeCategory(department.id);
    const leaf = await makeCategory(middle.id);
    const requested = await makeAsset({ categoryId: leaf.id, make: 'Shure', model: 'SM58' });
    const substitute = await makeAsset({ categoryId: leaf.id, make: 'Shure', model: 'Beta 58' });
    const topLevel = await makeAsset({ categoryId: department.id });
    const uncategorised = await makeAsset();

    const event = await makeEvent();
    await makeLine(event.id, { assetId: requested.id }, 2, [[substitute, 2]]);
    await makeLine(event.id, { assetId: requested.id }, 1, [[substitute, 1]]);
    await makeLine(event.id, { categoryId: leaf.id }, 4, [[substitute, 4]]);
    await makeLine(event.id, { assetId: topLevel.id }, 2, [[topLevel, 2]]);
    await makeLine(event.id, { categoryId: department.id }, 3, [[topLevel, 3]]);
    await makeLine(event.id, { categoryId: leaf.id }, 1, [[requested, 1]]);
    await reserve(event.id, uncategorised, 1);

    const { body } = await getSheet(event.id);
    expect(itemsOf(body)).toHaveLength(4);
    expect(itemFor(body, substitute)).toEqual({
      ...summary(substitute),
      quantity: 7,
      out: 0,
      back: 0,
      shelf: null,
      department: department.name,
      overbooked: false,
      substituteFor: [{ asset: summary(requested), quantity: 3 }],
    });
    expect(itemFor(body, topLevel)).toMatchObject({ quantity: 5, department: department.name, substituteFor: [] });
    expect(itemFor(body, requested)).toMatchObject({ quantity: 1, department: department.name, substituteFor: [] });
    expect(itemFor(body, uncategorised)).toMatchObject({ department: null, substituteFor: [] });
  });

  it('lists missing units oldest line first, with notes, and skips full lines', async () => {
    const category = await makeCategory();
    const asset = await makeAsset({ categoryId: category.id });
    const event = await makeEvent();
    // Inserted newest first, so insertion order is not the answer.
    const unfilled = await makeLine(event.id, { assetId: asset.id, createdAt: day(3) }, 2);
    await makeLine(event.id, { assetId: asset.id, createdAt: day(2) }, 1, [[asset, 1]]);
    const partial = await makeLine(event.id, { categoryId: category.id, notes: 'band', createdAt: day(1) }, 5, [[asset, 2]]);

    const { body } = await getSheet(event.id);
    expect(body.shortages).toEqual([
      { id: partial.id, category: { id: category.id, name: category.name }, asset: null, quantity: 3, notes: 'band' },
      { id: unfilled.id, category: null, asset: summary(asset), quantity: 2, notes: null },
    ]);
  });

  it('flags only over-booked assets and leaves other events off the sheet', async () => {
    const scarce = await makeAsset({ quantity: SMALL_STOCK });
    // Exactly enough for both events: counting this event against itself would flag it.
    const exactFit = await makeAsset({ quantity: SMALL_STOCK });
    const elsewhere = await makeAsset();
    const event = await makeEvent();
    await reserve(event.id, scarce, SMALL_STOCK);
    await reserve(event.id, exactFit, 1);
    const other = await makeEvent();
    await reserve(other.id, scarce, 1);
    await reserve(other.id, exactFit, 1);
    await reserve(other.id, elsewhere, 1);
    await makeLine(other.id, { assetId: elsewhere.id }, 1);

    const { body } = await getSheet(event.id);
    expect(body.hasGearWindow).toBe(true);
    expect(body.shortages).toEqual([]);
    expect(itemsOf(body)).toHaveLength(2);
    expect(itemFor(body, scarce)).toMatchObject({ quantity: SMALL_STOCK, overbooked: true });
    expect(itemFor(body, exactFit)).toMatchObject({ quantity: 1, overbooked: false });
  });

  it('returns the sheet for an event without dates, flagging nothing', async () => {
    const scarce = await makeAsset({ quantity: SMALL_STOCK });
    const event = await makeEvent(NO_DATES);
    await makeLine(event.id, { assetId: scarce.id }, STOCK, [[scarce, SMALL_STOCK + 1]]);

    const response = await getSheet(event.id);
    expect(response.status).toBe(HTTP_OK);
    expect(response.body.hasGearWindow).toBe(false);
    expect(itemFor(response.body, scarce)).toMatchObject({ quantity: SMALL_STOCK + 1, overbooked: false });
    expect(response.body.shortages).toHaveLength(1);
  });

  it('returns an empty sheet for an event with no lines', async () => {
    const event = await makeEvent();
    const response = await getSheet(event.id);
    expect(response.status).toBe(HTTP_OK);
    expect(response.body).toEqual({ storages: [], shortages: [], hasGearWindow: true });
  });

  it('404s an unknown event and 401s without a token', async () => {
    const missing = await getSheet(UNKNOWN_ID);
    expect(missing.status).toBe(HTTP_NOT_FOUND);
    expect(missing.body).toEqual({ error: 'Event not found' });

    const event = await makeEvent();
    const anonymous = await request(app).get(`/api/events/${event.id}/pull-sheet`);
    expect(anonymous.status).toBe(HTTP_UNAUTHORIZED);
  });
});
