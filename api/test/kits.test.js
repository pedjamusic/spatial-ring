import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const UNKNOWN_ID = 'does-not-exist';
const FLOOR_PIECES = 17;
const CRATES = 1;
const RAISED_QUANTITY = 9;
const LISTED_QUANTITY = 4;
const NOTE = 'Stage left';
const INVALID_REQUIRED_TEXT = [undefined, '', '   ', null, 7];
const EARLIER = new Date('2027-01-01T00:00:00Z');
const LATER = new Date('2027-01-02T00:00:00Z');
const LATEST = new Date('2027-01-03T00:00:00Z');

describe('Kits API', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { kits: [], events: [], assets: [], categories: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Kits and events first: their lines go with them, and lines RESTRICT the asset and category.
  afterEach(async () => {
    await prisma.kit.deleteMany({ where: { id: { in: created.kits } } });
    await prisma.event.deleteMany({ where: { id: { in: created.events } } });
    await prisma.asset.deleteMany({ where: { id: { in: created.assets } } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: created.categories } } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const kitUrl = (id = '') => `/api/kits${id ? `/${id}` : ''}`;
  const lineUrl = (kitId, id = '') => `/api/kits/${kitId}/lines${id ? `/${id}` : ''}`;

  async function addKit(body) {
    const response = await request(app).post(kitUrl()).set(auth).send(body);
    if (response.body.id) created.kits.push(response.body.id);
    return response;
  }

  async function makeKit(data = {}) {
    const kit = await prisma.kit.create({ data: { name: unique('Kit'), ...data } });
    created.kits.push(kit.id);
    return kit;
  }

  async function makeAsset() {
    const asset = await prisma.asset.create({ data: { name: unique('Kit asset'), make: 'Shure', model: 'SM58' } });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeCategory() {
    const category = await prisma.assetCategory.create({ data: { name: unique('Kit category') } });
    created.categories.push(category.id);
    return category;
  }

  const addLine = (kitId, body) => request(app).post(lineUrl(kitId)).set(auth).send(body);
  const storedLine = (id) => prisma.kitLine.findUnique({ where: { id } });

  it('refuses a caller who is not logged in', async () => {
    const kit = await makeKit();

    expect((await request(app).get(kitUrl())).status).toBe(HTTP_UNAUTHORIZED);
    expect((await request(app).get(lineUrl(kit.id))).status).toBe(HTTP_UNAUTHORIZED);
  });

  describe('kits', () => {
    it('creates a kit with a trimmed name and reads it back without lines', async () => {
      const name = unique('Small stage floor');

      const response = await addKit({ name: `  ${name}  `, notes: NOTE });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toMatchObject({ name, notes: NOTE });
      const read = await request(app).get(kitUrl(response.body.id)).set(auth);
      expect(read.status).toBe(HTTP_OK);
      expect(read.body).toEqual(response.body);
      expect(read.body).not.toHaveProperty('lines');
    });

    it('lists by name, paged, and searches the name only', async () => {
      const marker = randomUUID();
      const second = await makeKit({ name: `B ${marker}` });
      const first = await makeKit({ name: `A ${marker}` });
      await makeKit({ notes: marker });

      const response = await request(app).get(kitUrl()).query({ search: marker.toUpperCase() }).set(auth);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.data.map((kit) => kit.id)).toEqual([first.id, second.id]);
      expect(response.body.meta.total).toBe(response.body.data.length);
      const page = await request(app).get(kitUrl()).query({ search: marker, limit: 1, page: 2 }).set(auth);
      expect(page.body.data.map((kit) => kit.id)).toEqual([second.id]);
    });

    it('renames a kit and keeps the fields a PUT leaves out', async () => {
      const kit = await makeKit({ notes: NOTE });
      const name = unique('Renamed');

      const renamed = await request(app).put(kitUrl(kit.id)).set(auth).send({ name });
      expect(renamed.status).toBe(HTTP_OK);
      expect(renamed.body).toMatchObject({ name, notes: NOTE });

      const cleared = await request(app).put(kitUrl(kit.id)).set(auth).send({ notes: null });
      expect(cleared.status).toBe(HTTP_OK);
      expect(cleared.body).toMatchObject({ name, notes: null });
    });

    it.each(INVALID_REQUIRED_TEXT)('rejects the name %j on create', async (name) => {
      const notes = unique('Nameless');

      const response = await addKit({ name, notes });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await prisma.kit.count({ where: { notes } })).toBe(0);
    });

    it('rejects a blank name on rename', async () => {
      const kit = await makeKit();

      const response = await request(app).put(kitUrl(kit.id)).set(auth).send({ name: '' });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect((await prisma.kit.findUnique({ where: { id: kit.id } })).name).toBe(kit.name);
    });

    it('answers 409 for a name that is taken, on create and on rename', async () => {
      const taken = await makeKit();
      const other = await makeKit();

      const duplicate = await addKit({ name: taken.name });
      const rename = await request(app).put(kitUrl(other.id)).set(auth).send({ name: taken.name });

      expect(duplicate.status).toBe(HTTP_CONFLICT);
      expect(rename.status).toBe(HTTP_CONFLICT);
      expect((await prisma.kit.findUnique({ where: { id: other.id } })).name).toBe(other.name);
    });

    it('answers 404 for an unknown kit on every endpoint', async () => {
      const category = await makeCategory();
      const calls = [
        request(app).get(kitUrl(UNKNOWN_ID)),
        request(app).put(kitUrl(UNKNOWN_ID)).send({ notes: NOTE }),
        request(app).delete(kitUrl(UNKNOWN_ID)),
        request(app).get(lineUrl(UNKNOWN_ID)),
        request(app).post(lineUrl(UNKNOWN_ID)).send({ categoryId: category.id, quantity: CRATES }),
        request(app).put(lineUrl(UNKNOWN_ID, UNKNOWN_ID)).send({ quantity: CRATES }),
        request(app).delete(lineUrl(UNKNOWN_ID, UNKNOWN_ID)),
      ];

      for (const call of calls) expect((await call.set(auth)).status).toBe(HTTP_NOT_FOUND);
    });

    it('deletes a kit and its lines but not the asset', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const line = await addLine(kit.id, { assetId: asset.id, quantity: CRATES });

      const response = await request(app).delete(kitUrl(kit.id)).set(auth);

      expect(response.status).toBe(HTTP_NO_CONTENT);
      expect((await request(app).get(kitUrl(kit.id)).set(auth)).status).toBe(HTTP_NOT_FOUND);
      expect(await storedLine(line.body.id)).toBeNull();
      expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
    });
  });

  describe('lines', () => {
    it('creates a category line with the full line shape', async () => {
      const kit = await makeKit();
      const category = await makeCategory();

      const response = await addLine(kit.id, { categoryId: category.id, assetId: '', quantity: FLOOR_PIECES, notes: NOTE });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toEqual({
        id: expect.any(String),
        kitId: kit.id,
        categoryId: category.id,
        assetId: null,
        quantity: FLOOR_PIECES,
        notes: NOTE,
        createdAt: expect.any(String),
        category: { id: category.id, name: category.name },
        asset: null,
      });
    });

    it('creates an asset line with the asset summary', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();

      const response = await addLine(kit.id, { assetId: asset.id, quantity: CRATES });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toMatchObject({
        categoryId: null,
        assetId: asset.id,
        notes: null,
        category: null,
        asset: { id: asset.id, name: asset.name, make: 'Shure', model: 'SM58' },
      });
    });

    it('lists the lines of one kit, oldest first', async () => {
      const kit = await makeKit();
      const category = await makeCategory();
      const data = { categoryId: category.id, quantity: CRATES };
      // Inserted newest first, so insertion order can't pass for the sort.
      const newer = await prisma.kitLine.create({ data: { ...data, kitId: kit.id, createdAt: LATER } });
      const older = await prisma.kitLine.create({ data: { ...data, kitId: kit.id, createdAt: EARLIER } });
      await prisma.kitLine.create({ data: { ...data, kitId: (await makeKit()).id } });

      const response = await request(app).get(lineUrl(kit.id)).set(auth);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.data.map((line) => line.id)).toEqual([older.id, newer.id]);
    });

    it('rejects both targets or neither', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const category = await makeCategory();

      const both = await addLine(kit.id, { categoryId: category.id, assetId: asset.id, quantity: CRATES });
      const neither = await addLine(kit.id, { quantity: CRATES });

      expect(both.status).toBe(HTTP_BAD_REQUEST);
      expect(neither.status).toBe(HTTP_BAD_REQUEST);
      expect(await prisma.kitLine.count({ where: { kitId: kit.id } })).toBe(0);
    });

    it.each([
      ['categoryId', 'Category not found'],
      ['assetId', 'Asset not found'],
    ])('rejects an unknown %s', async (field, error) => {
      const kit = await makeKit();

      const response = await addLine(kit.id, { [field]: UNKNOWN_ID, quantity: CRATES });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe(error);
    });

    // The full list of bad quantities is in event-requirements.test.js: both use the same parser.
    it('rejects a bad quantity', async () => {
      const kit = await makeKit();
      const category = await makeCategory();

      const response = await addLine(kit.id, { categoryId: category.id, quantity: 0 });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await prisma.kitLine.count({ where: { kitId: kit.id } })).toBe(0);
    });

    it('updates quantity and notes, keeping what is left out', async () => {
      const kit = await makeKit();
      const category = await makeCategory();
      const line = await addLine(kit.id, { categoryId: category.id, quantity: CRATES, notes: NOTE });
      const url = lineUrl(kit.id, line.body.id);

      const raised = await request(app).put(url).set(auth).send({ quantity: RAISED_QUANTITY });
      expect(raised.status).toBe(HTTP_OK);
      expect(raised.body).toEqual({ ...line.body, quantity: RAISED_QUANTITY });

      const cleared = await request(app).put(url).set(auth).send({ notes: null });
      expect(cleared.body).toEqual({ ...line.body, quantity: RAISED_QUANTITY, notes: null });
    });

    it('refuses to change the target or take a bad quantity on PUT', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const category = await makeCategory();
      const line = await addLine(kit.id, { categoryId: category.id, quantity: CRATES });
      const url = lineUrl(kit.id, line.body.id);
      const before = await storedLine(line.body.id);

      for (const body of [{ assetId: asset.id }, { categoryId: category.id }, { quantity: 0 }, { quantity: null }]) {
        const response = await request(app).put(url).set(auth).send(body);
        expect(response.status).toBe(HTTP_BAD_REQUEST);
      }

      expect(await storedLine(line.body.id)).toEqual(before);
    });

    it('does not reach a line through another kit', async () => {
      const kit = await makeKit();
      const other = await makeKit();
      const category = await makeCategory();
      const line = await addLine(kit.id, { categoryId: category.id, quantity: CRATES });
      const url = lineUrl(other.id, line.body.id);
      const before = await storedLine(line.body.id);

      const update = await request(app).put(url).set(auth).send({ quantity: RAISED_QUANTITY });
      const removal = await request(app).delete(url).set(auth);

      expect(update.status).toBe(HTTP_NOT_FOUND);
      expect(removal.status).toBe(HTTP_NOT_FOUND);
      expect(await storedLine(line.body.id)).toEqual(before);
    });

    it('deletes a line', async () => {
      const kit = await makeKit();
      const category = await makeCategory();
      const line = await addLine(kit.id, { categoryId: category.id, quantity: CRATES });

      const response = await request(app).delete(lineUrl(kit.id, line.body.id)).set(auth);

      expect(response.status).toBe(HTTP_NO_CONTENT);
      expect(await storedLine(line.body.id)).toBeNull();
    });
  });

  describe('gear used in a kit', () => {
    it('cannot be deleted', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const category = await makeCategory();
      await addLine(kit.id, { assetId: asset.id, quantity: CRATES });
      await addLine(kit.id, { categoryId: category.id, quantity: CRATES });

      const assetResponse = await request(app).delete(`/api/assets/${asset.id}`).set(auth);
      const categoryResponse = await request(app).delete(`/api/assetCategories/${category.id}`).set(auth);

      expect(assetResponse.status).toBe(HTTP_BAD_REQUEST);
      expect(categoryResponse.status).toBe(HTTP_BAD_REQUEST);
      expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
      expect(await prisma.assetCategory.findUnique({ where: { id: category.id } })).not.toBeNull();
    });
  });

  describe('adding a kit to an event', () => {
    const requirementsUrl = (eventId) => `/api/events/${eventId}/requirements`;
    const addKitToEvent = (eventId, body) =>
      request(app).post(`${requirementsUrl(eventId)}/add-kit`).set(auth).send(body);

    // No dates: applying a kit reserves nothing, so it must not need a gear window.
    async function makeEvent() {
      const event = await prisma.event.create({ data: { name: unique('Kit event') } });
      created.events.push(event.id);
      return event;
    }

    async function eventLines(eventId) {
      const response = await request(app).get(requirementsUrl(eventId)).set(auth);
      expect(response.status).toBe(HTTP_OK);
      return response.body.data;
    }

    const makeKitLine = (kitId, data) => prisma.kitLine.create({ data: { kitId, quantity: CRATES, ...data } });

    it('copies the lines in the order of the kit, with nothing reserved', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const category = await makeCategory();
      const event = await makeEvent();
      // Inserted out of order, so insertion order can't pass for the order of the kit.
      await makeKitLine(kit.id, { assetId: asset.id, createdAt: LATEST });
      await makeKitLine(kit.id, { categoryId: category.id, quantity: FLOOR_PIECES, notes: NOTE, createdAt: EARLIER });
      await makeKitLine(kit.id, { assetId: asset.id, quantity: RAISED_QUANTITY, createdAt: LATER });

      const response = await addKitToEvent(event.id, { kitId: kit.id });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toEqual({ added: 3 });
      const lines = await eventLines(event.id);
      expect(lines.map(({ categoryId, assetId, quantity, notes }) => ({ categoryId, assetId, quantity, notes }))).toEqual([
        { categoryId: category.id, assetId: null, quantity: FLOOR_PIECES, notes: NOTE },
        { categoryId: null, assetId: asset.id, quantity: RAISED_QUANTITY, notes: null },
        { categoryId: null, assetId: asset.id, quantity: CRATES, notes: null },
      ]);
      for (const line of lines) expect(line).toMatchObject({ covered: 0, reservations: [] });
    });

    it('adds a new line instead of merging with one the event already lists', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const event = await makeEvent();
      await makeKitLine(kit.id, { assetId: asset.id, quantity: RAISED_QUANTITY });
      await prisma.eventRequirement.create({
        data: { eventId: event.id, assetId: asset.id, quantity: LISTED_QUANTITY, notes: NOTE },
      });
      const [listed] = await eventLines(event.id);

      await addKitToEvent(event.id, { kitId: kit.id });

      const lines = await eventLines(event.id);
      expect(lines).toEqual([listed, expect.objectContaining({ assetId: asset.id, quantity: RAISED_QUANTITY })]);
    });

    it('leaves the event alone when the kit changes later', async () => {
      const kit = await makeKit();
      const category = await makeCategory();
      const event = await makeEvent();
      const changed = await makeKitLine(kit.id, { categoryId: category.id });
      const removed = await makeKitLine(kit.id, { categoryId: category.id, quantity: FLOOR_PIECES });
      await addKitToEvent(event.id, { kitId: kit.id });
      const copied = await eventLines(event.id);
      expect(copied).toHaveLength(2);

      const update = await request(app).put(lineUrl(kit.id, changed.id)).set(auth).send({ quantity: RAISED_QUANTITY });
      const removal = await request(app).delete(lineUrl(kit.id, removed.id)).set(auth);

      expect(update.status).toBe(HTTP_OK);
      expect(removal.status).toBe(HTTP_NO_CONTENT);
      expect(await eventLines(event.id)).toEqual(copied);
    });

    it('answers 409 for an empty kit and 400 for an unknown one, adding nothing', async () => {
      const kit = await makeKit();
      const event = await makeEvent();

      const empty = await addKitToEvent(event.id, { kitId: kit.id });
      const unknown = await addKitToEvent(event.id, { kitId: UNKNOWN_ID });

      expect(empty.status).toBe(HTTP_CONFLICT);
      expect(empty.body.error).toBe('This kit is empty');
      expect(unknown.status).toBe(HTTP_BAD_REQUEST);
      expect(unknown.body.error).toBe('Kit not found');
      expect(await eventLines(event.id)).toEqual([]);
    });

    it.each(INVALID_REQUIRED_TEXT)('rejects the kitId %j', async (kitId) => {
      const event = await makeEvent();

      const response = await addKitToEvent(event.id, { kitId });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe('Kit is required');
    });

    it('answers 404 for an unknown event and 401 when not logged in', async () => {
      const kit = await makeKit();
      const event = await makeEvent();

      const unknown = await addKitToEvent(UNKNOWN_ID, { kitId: kit.id });
      const anonymous = await request(app).post(`${requirementsUrl(event.id)}/add-kit`).send({ kitId: kit.id });

      expect(unknown.status).toBe(HTTP_NOT_FOUND);
      expect(anonymous.status).toBe(HTTP_UNAUTHORIZED);
    });
  });

  // The constraints must hold even for code that bypasses the routes.
  describe('database constraints', () => {
    it('rejects bad lines written directly', async () => {
      const kit = await makeKit();
      const asset = await makeAsset();
      const category = await makeCategory();
      const insert = (data) => prisma.kitLine.create({ data: { kitId: kit.id, quantity: CRATES, ...data } });

      await expect(insert({ categoryId: category.id, assetId: asset.id })).rejects.toThrow('KitLine_one_target_check');
      await expect(insert({})).rejects.toThrow('KitLine_one_target_check');
      await expect(insert({ assetId: asset.id, quantity: 0 })).rejects.toThrow('KitLine_quantity_check');
      expect(await prisma.kitLine.count({ where: { kitId: kit.id } })).toBe(0);
    });
  });
});
