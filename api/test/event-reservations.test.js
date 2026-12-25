import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const UNKNOWN_ID = 'does-not-exist';
const TESTER_EMAIL = 'tester@example.com';
const STOCK = 5;
const LINE_QUANTITY = 4;
const FIRST_COUNT = 2;
const SECOND_COUNT = 3;
const LOWERED_COUNT = 1;
const RACE_LOWERED_QUANTITY = 2;
const RACE_ROUNDS = 3;
const OTHER_EVENT_HOLDS = 4;
const SMALL_STOCK = 2;
const LARGE_STOCK = 8;
const BIG_LINE_QUANTITY = 11;
const NEAR_VISIT_ORDER = 1;
const FAR_VISIT_ORDER = 2;
const AUTO_FILL_ASSETS = 3;
const AUTO_FILL_RACE_ROUNDS = 5;
// Long enough for a request to reach the row it has to wait for.
const LOCK_WAIT_MS = 100;
const INVALID_QUANTITIES = [0, -1, 1.5, 'abc', null];
// June 2027, whole days at 00:00 UTC. Windows are [start, end + 1 day).
const day = (n) => new Date(Date.UTC(2027, 5, n));
const SHOW_DATES = { startsAt: day(10), endsAt: day(12) };

describe('Event reservations API', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { requirements: [], events: [], assets: [], categories: [], warehouses: [], users: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Children first: the foreign keys are RESTRICT. Reservations go with their requirement (cascade).
  afterEach(async () => {
    const { requirements, events, assets, categories, warehouses, users } = created;
    await prisma.reservation.deleteMany({
      where: { OR: [{ requirementId: { in: requirements } }, { assetId: { in: assets } }, { requirement: { eventId: { in: events } } }] },
    });
    await prisma.eventRequirement.deleteMany({
      where: { OR: [{ id: { in: requirements } }, { eventId: { in: events } }] },
    });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.asset.deleteMany({ where: { id: { in: assets } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: warehouses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    // Children before parents.
    await prisma.assetCategory.deleteMany({ where: { id: { in: categories }, parentId: { not: null } } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: categories } } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const url = (eventId, requirementId, assetId = '') =>
    `/api/events/${eventId}/requirements/${requirementId}/reservations${assetId ? `/${assetId}` : ''}`;

  async function makeEvent(dates = SHOW_DATES) {
    const event = await prisma.event.create({ data: { name: unique('Reservations event'), ...dates } });
    created.events.push(event.id);
    return event;
  }

  async function makeCategory(parentId = null) {
    const category = await prisma.assetCategory.create({ data: { name: unique('Res category'), parentId } });
    created.categories.push(category.id);
    return category;
  }

  async function makeAsset(data = {}) {
    const asset = await prisma.asset.create({ data: { name: unique('Res asset'), quantity: STOCK, ...data } });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeLine(eventId, data, quantity = LINE_QUANTITY) {
    const line = await prisma.eventRequirement.create({ data: { eventId, quantity, ...data } });
    created.requirements.push(line.id);
    return line;
  }

  const put = (eventId, lineId, assetId, quantity) =>
    request(app).put(url(eventId, lineId, assetId)).set(auth).send({ quantity });

  const stored = (lineId) => prisma.reservation.findMany({ where: { requirementId: lineId } });
  const coveredOf = async (lineId) => (await stored(lineId)).reduce((sum, r) => sum + r.quantity, 0);

  // A category line with one asset in it, on a dated event.
  async function categoryScene(dates) {
    const event = await makeEvent(dates);
    const category = await makeCategory();
    const asset = await makeAsset({ categoryId: category.id });
    const line = await makeLine(event.id, { categoryId: category.id });
    return { event, category, asset, line };
  }

  describe('happy paths', () => {
    it('reserves, lists with the asset summary, then deletes', async () => {
      const { event, asset, line } = await categoryScene();

      const set = await put(event.id, line.id, asset.id, FIRST_COUNT);
      expect(set.status).toBe(HTTP_OK);
      const tester = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
      expect(set.body).toMatchObject({
        requirementId: line.id,
        assetId: asset.id,
        quantity: FIRST_COUNT,
        createdById: tester.id,
        covered: FIRST_COUNT,
        asset: { id: asset.id, name: asset.name, make: null, model: null },
      });

      const list = await request(app).get(url(event.id, line.id)).set(auth);
      expect(list.status).toBe(HTTP_OK);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ id: set.body.id, assetId: asset.id, quantity: FIRST_COUNT });

      const removed = await request(app).delete(url(event.id, line.id, asset.id)).set(auth);
      expect(removed.status).toBe(HTTP_NO_CONTENT);
      expect(await stored(line.id)).toHaveLength(0);
    });

    it('is idempotent: the same PUT twice leaves one row and the same covered', async () => {
      const { event, asset, line } = await categoryScene();

      const first = await put(event.id, line.id, asset.id, FIRST_COUNT);
      const second = await put(event.id, line.id, asset.id, FIRST_COUNT);

      expect(second.status).toBe(HTTP_OK);
      expect(second.body.id).toBe(first.body.id);
      expect(second.body.covered).toBe(FIRST_COUNT);
      expect(await stored(line.id)).toHaveLength(1);
    });

    it('lowers and raises an existing row and keeps its creator', async () => {
      const { event, asset, line } = await categoryScene();
      const first = await put(event.id, line.id, asset.id, SECOND_COUNT);

      const lowered = await put(event.id, line.id, asset.id, LOWERED_COUNT);
      expect(lowered.body).toMatchObject({ id: first.body.id, quantity: LOWERED_COUNT, covered: LOWERED_COUNT });

      const raised = await put(event.id, line.id, asset.id, LINE_QUANTITY);
      expect(raised.body).toMatchObject({ id: first.body.id, quantity: LINE_QUANTITY, covered: LINE_QUANTITY });
      expect(raised.body.createdById).toBe(first.body.createdById);
    });

    it('404s a line under another event on GET, PUT and DELETE', async () => {
      const { asset, line } = await categoryScene();
      const other = await makeEvent();

      expect((await request(app).get(url(other.id, line.id)).set(auth)).status).toBe(HTTP_NOT_FOUND);
      expect((await put(other.id, line.id, asset.id, 1)).status).toBe(HTTP_NOT_FOUND);
      expect((await request(app).delete(url(other.id, line.id, asset.id)).set(auth)).status).toBe(HTTP_NOT_FOUND);
    });

    it('404s deleting a reservation that does not exist', async () => {
      const { event, asset, line } = await categoryScene();
      const response = await request(app).delete(url(event.id, line.id, asset.id)).set(auth);
      expect(response.status).toBe(HTTP_NOT_FOUND);
    });
  });

  describe('validation', () => {
    it.each(INVALID_QUANTITIES)('400s quantity %j', async (bad) => {
      const { event, asset, line } = await categoryScene();
      const response = await put(event.id, line.id, asset.id, bad);
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await stored(line.id)).toHaveLength(0);
    });

    it('400s a missing quantity', async () => {
      const { event, asset, line } = await categoryScene();
      const response = await request(app).put(url(event.id, line.id, asset.id)).set(auth).send({});
      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });

    it('400s an unknown asset', async () => {
      const { event, line } = await categoryScene();
      const response = await put(event.id, line.id, UNKNOWN_ID, 1);
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe('Asset not found');
    });

    it('400s an asset from another category on a category line', async () => {
      const { event, line } = await categoryScene();
      const elsewhere = await makeCategory();
      const stranger = await makeAsset({ categoryId: elsewhere.id });
      const uncategorised = await makeAsset();

      expect((await put(event.id, line.id, stranger.id, 1)).status).toBe(HTTP_BAD_REQUEST);
      expect((await put(event.id, line.id, uncategorised.id, 1)).status).toBe(HTTP_BAD_REQUEST);
    });

    it('accepts an asset from a sub-category on a category line', async () => {
      const { event, category, line } = await categoryScene();
      const child = await makeCategory(category.id);
      const nested = await makeAsset({ categoryId: child.id });

      expect((await put(event.id, line.id, nested.id, 1)).status).toBe(HTTP_OK);
    });

    it('accepts a same-category substitute on an asset line and rejects other categories', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const wanted = await makeAsset({ categoryId: category.id });
      const substitute = await makeAsset({ categoryId: category.id });
      const elsewhere = await makeCategory();
      const stranger = await makeAsset({ categoryId: elsewhere.id });
      const line = await makeLine(event.id, { assetId: wanted.id });

      expect((await put(event.id, line.id, wanted.id, 1)).status).toBe(HTTP_OK);
      expect((await put(event.id, line.id, substitute.id, 1)).status).toBe(HTTP_OK);
      expect((await put(event.id, line.id, stranger.id, 1)).status).toBe(HTTP_BAD_REQUEST);
    });

    it('400s any other asset when the line asset has no category', async () => {
      const event = await makeEvent();
      const wanted = await makeAsset();
      const other = await makeAsset();
      const line = await makeLine(event.id, { assetId: wanted.id });

      expect((await put(event.id, line.id, other.id, 1)).status).toBe(HTTP_BAD_REQUEST);
    });
  });

  describe('conflicts', () => {
    it('409s an event without dates', async () => {
      const event = await makeEvent({});
      const category = await makeCategory();
      const asset = await makeAsset({ categoryId: category.id });
      const line = await makeLine(event.id, { categoryId: category.id });

      const response = await put(event.id, line.id, asset.id, 1);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(await stored(line.id)).toHaveLength(0);
    });

    it('409s past the line quantity, counting the other assets of the line', async () => {
      const { event, category, asset, line } = await categoryScene();
      const second = await makeAsset({ categoryId: category.id });
      await put(event.id, line.id, asset.id, SECOND_COUNT);

      const response = await put(event.id, line.id, second.id, SECOND_COUNT);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body.error).toContain(`${LINE_QUANTITY - SECOND_COUNT} still short`);
      expect(await coveredOf(line.id)).toBe(SECOND_COUNT);
    });

    it('409s past the free stock, counting an overlapping other event', async () => {
      const { event, category, asset, line } = await categoryScene();
      const other = await makeEvent({ startsAt: day(11), endsAt: day(13) });
      const otherLine = await makeLine(other.id, { categoryId: category.id });
      await put(other.id, otherLine.id, asset.id, OTHER_EVENT_HOLDS);

      const tooMany = await put(event.id, line.id, asset.id, STOCK - OTHER_EVENT_HOLDS + 1);
      expect(tooMany.status).toBe(HTTP_CONFLICT);
      expect(tooMany.body.error).toContain(`${STOCK - OTHER_EVENT_HOLDS} free`);

      const fits = await put(event.id, line.id, asset.id, STOCK - OTHER_EVENT_HOLDS);
      expect(fits.status).toBe(HTTP_OK);
    });

    it('ignores another event that does not overlap', async () => {
      const { event, category, asset, line } = await categoryScene();
      const later = await makeEvent({ startsAt: day(20), endsAt: day(21) });
      const laterLine = await makeLine(later.id, { categoryId: category.id });
      await put(later.id, laterLine.id, asset.id, STOCK);

      expect((await put(event.id, line.id, asset.id, LINE_QUANTITY)).status).toBe(HTTP_OK);
    });

    it('409s a Maintenance asset', async () => {
      const { event, category, line } = await categoryScene();
      const broken = await makeAsset({ categoryId: category.id, status: 'Maintenance' });

      const response = await put(event.id, line.id, broken.id, 1);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(await stored(line.id)).toHaveLength(0);
    });

    it('409s a second line of the same event taking units the first line holds', async () => {
      const { event, category, asset, line } = await categoryScene();
      const lineB = await makeLine(event.id, { categoryId: category.id });
      await put(event.id, line.id, asset.id, SECOND_COUNT);

      const response = await put(event.id, lineB.id, asset.id, STOCK - SECOND_COUNT + 1);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect((await put(event.id, lineB.id, asset.id, STOCK - SECOND_COUNT)).status).toBe(HTTP_OK);
    });
  });

  describe('concurrency', () => {
    it('lets exactly one of two parallel PUTs for different assets through when their sum exceeds the line', async () => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const { event, category, asset, line } = await categoryScene();
        const second = await makeAsset({ categoryId: category.id });

        const responses = await Promise.all([
          put(event.id, line.id, asset.id, SECOND_COUNT),
          put(event.id, line.id, second.id, SECOND_COUNT),
        ]);

        expect(responses.map((r) => r.status).sort()).toEqual([HTTP_OK, HTTP_CONFLICT]);
        expect(await coveredOf(line.id)).toBeLessThanOrEqual(LINE_QUANTITY);
      }
    });

    it('keeps covered within quantity when a reserve races a requirements PUT that lowers it', async () => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const { event, category, asset, line } = await categoryScene();
        const second = await makeAsset({ categoryId: category.id });
        await put(event.id, line.id, asset.id, LOWERED_COUNT);

        await Promise.all([
          put(event.id, line.id, second.id, SECOND_COUNT),
          request(app)
            .put(`/api/events/${event.id}/requirements/${line.id}`)
            .set(auth)
            .send({ quantity: RACE_LOWERED_QUANTITY }),
        ]);

        const finalLine = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.id } });
        expect(await coveredOf(line.id)).toBeLessThanOrEqual(finalLine.quantity);
      }
    });
  });

  describe('auto-fill', () => {
    const autoFill = (eventId) => request(app).post(`/api/events/${eventId}/requirements/auto-fill`).set(auth);
    // Stored rows of a line as { assetId: quantity }.
    const holdings = async (lineId) => Object.fromEntries((await stored(lineId)).map((r) => [r.assetId, r.quantity]));
    const assetTotal = async (assetId) => (await prisma.reservation.findMany({ where: { assetId } }))
      .reduce((sum, r) => sum + r.quantity, 0);

    async function makeWarehouse(visitOrder) {
      const warehouse = await prisma.warehouse.create({ data: { name: unique('Res storage'), visitOrder } });
      created.warehouses.push(warehouse.id);
      return warehouse;
    }

    it('fills a category line and an asset line', async () => {
      const { event, asset, line } = await categoryScene();
      const wanted = await makeAsset();
      const assetLine = await makeLine(event.id, { assetId: wanted.id }, SECOND_COUNT);

      const response = await autoFill(event.id);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body).toEqual({ reserved: LINE_QUANTITY + SECOND_COUNT, linesShort: 0 });
      expect(await holdings(line.id)).toEqual({ [asset.id]: LINE_QUANTITY });
      expect(await holdings(assetLine.id)).toEqual({ [wanted.id]: SECOND_COUNT });
      const tester = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
      const rows = [...await stored(line.id), ...await stored(assetLine.id)];
      expect(rows.map((r) => r.createdById)).toEqual([tester.id, tester.id]);
    });

    it('fills an asset line before an older category line that could take its item', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      // The wanted item has the most free, so the broad line would take it if it went first.
      const wanted = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const other = await makeAsset({ categoryId: category.id, quantity: LINE_QUANTITY });
      const broad = await makeLine(event.id, { categoryId: category.id });
      const exact = await makeLine(event.id, { assetId: wanted.id }, STOCK);

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: LINE_QUANTITY + STOCK, linesShort: 0 });
      expect(await holdings(exact.id)).toEqual({ [wanted.id]: STOCK });
      expect(await holdings(broad.id)).toEqual({ [other.id]: LINE_QUANTITY });
    });

    it('fills a child-category line before an older parent-category line', async () => {
      const event = await makeEvent();
      const parent = await makeCategory();
      const child = await makeCategory(parent.id);
      const nested = await makeAsset({ categoryId: child.id, quantity: STOCK });
      const loose = await makeAsset({ categoryId: parent.id, quantity: LINE_QUANTITY });
      const broad = await makeLine(event.id, { categoryId: parent.id });
      const narrow = await makeLine(event.id, { categoryId: child.id }, STOCK);

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: LINE_QUANTITY + STOCK, linesShort: 0 });
      expect(await holdings(narrow.id)).toEqual({ [nested.id]: STOCK });
      expect(await holdings(broad.id)).toEqual({ [loose.id]: LINE_QUANTITY });
    });

    it('takes one asset with enough free over several smaller ones', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      await makeAsset({ categoryId: category.id, quantity: SMALL_STOCK });
      await makeAsset({ categoryId: category.id, quantity: SMALL_STOCK });
      const large = await makeAsset({ categoryId: category.id, quantity: LARGE_STOCK });
      const line = await makeLine(event.id, { categoryId: category.id });

      await autoFill(event.id);

      expect(await holdings(line.id)).toEqual({ [large.id]: LINE_QUANTITY });
    });

    it('spills a line bigger than any asset over to the next one', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const small = await makeAsset({ categoryId: category.id, quantity: SMALL_STOCK });
      const large = await makeAsset({ categoryId: category.id, quantity: LARGE_STOCK });
      const medium = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const line = await makeLine(event.id, { categoryId: category.id }, BIG_LINE_QUANTITY);

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: BIG_LINE_QUANTITY, linesShort: 0 });
      expect(await holdings(line.id)).toEqual({ [large.id]: LARGE_STOCK, [medium.id]: BIG_LINE_QUANTITY - LARGE_STOCK });
      expect(await assetTotal(small.id)).toBe(0);
    });

    // Names are chosen so that the name tie-break alone would pick the wrong asset.
    it.each([
      ['the lower visit order', FAR_VISIT_ORDER],
      ['a resting location over none', null],
    ])('breaks equal free stock by %s', async (_, losingOrder) => {
      const event = await makeEvent();
      const category = await makeCategory();
      const near = await makeWarehouse(NEAR_VISIT_ORDER);
      const losingPlace = losingOrder === null ? null : await makeWarehouse(losingOrder);
      await makeAsset({ name: unique('A'), categoryId: category.id, restingLocationId: losingPlace?.id ?? null });
      const winner = await makeAsset({ name: unique('B'), categoryId: category.id, restingLocationId: near.id });
      const line = await makeLine(event.id, { categoryId: category.id });

      await autoFill(event.id);

      expect(await holdings(line.id)).toEqual({ [winner.id]: LINE_QUANTITY });
    });

    it('tops up the asset the line holds and keeps who reserved it', async () => {
      const { event, category, asset: held, line } = await categoryScene();
      await makeAsset({ categoryId: category.id, quantity: LARGE_STOCK });
      const colleague = await prisma.user.create({
        data: { name: 'Colleague', email: `${randomUUID()}@example.com`, passwordHash: 'unused' },
      });
      created.users.push(colleague.id);
      await prisma.reservation.create({
        data: { requirementId: line.id, assetId: held.id, quantity: LOWERED_COUNT, createdById: colleague.id },
      });

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: LINE_QUANTITY - LOWERED_COUNT, linesShort: 0 });
      expect(await stored(line.id)).toEqual([
        expect.objectContaining({ assetId: held.id, quantity: LINE_QUANTITY, createdById: colleague.id }),
      ]);
    });

    it('never substitutes on an asset line, and counts it as short', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const wanted = await makeAsset({ categoryId: category.id, quantity: SMALL_STOCK });
      const substitute = await makeAsset({ categoryId: category.id });
      const line = await makeLine(event.id, { assetId: wanted.id });

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: SMALL_STOCK, linesShort: 1 });
      expect(await holdings(line.id)).toEqual({ [wanted.id]: SMALL_STOCK });
      expect(await assetTotal(substitute.id)).toBe(0);
    });

    it('skips gear held by an overlapping event and Maintenance gear', async () => {
      const { event, category, asset, line } = await categoryScene();
      const broken = await makeAsset({ categoryId: category.id, quantity: LARGE_STOCK, status: 'Maintenance' });
      const other = await makeEvent({ startsAt: day(11), endsAt: day(13) });
      const otherLine = await makeLine(other.id, { categoryId: category.id });
      await put(other.id, otherLine.id, asset.id, OTHER_EVENT_HOLDS);

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: STOCK - OTHER_EVENT_HOLDS, linesShort: 1 });
      expect(await holdings(line.id)).toEqual({ [asset.id]: STOCK - OTHER_EVENT_HOLDS });
      expect(await assetTotal(broken.id)).toBe(0);
    });

    it('reserves nothing and changes no row on a second call', async () => {
      const { event, line } = await categoryScene();
      await autoFill(event.id);
      const before = await stored(line.id);

      const response = await autoFill(event.id);

      expect(response.body).toEqual({ reserved: 0, linesShort: 0 });
      expect(await stored(line.id)).toEqual(before);
    });

    it('404s an unknown event', async () => {
      const response = await autoFill(UNKNOWN_ID);
      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(response.body.error).toBe('Event not found');
    });

    it('409s an event without dates and stores nothing', async () => {
      const { event, line } = await categoryScene({});

      const response = await autoFill(event.id);

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(await stored(line.id)).toHaveLength(0);
    });

    it('200s zeros for an event with no lines', async () => {
      const event = await makeEvent();
      const response = await autoFill(event.id);
      expect(response.status).toBe(HTTP_OK);
      expect(response.body).toEqual({ reserved: 0, linesShort: 0 });
    });

    it('never over-reserves when two overlapping events auto-fill at once', async () => {
      for (let round = 0; round < AUTO_FILL_RACE_ROUNDS; round += 1) {
        const first = await makeEvent();
        const second = await makeEvent();
        const category = await makeCategory();
        const assets = [];
        for (let i = 0; i < AUTO_FILL_ASSETS; i += 1) assets.push(await makeAsset({ categoryId: category.id }));
        // Each event wants everything, so both reach for the same assets.
        for (const event of [first, second]) {
          await makeLine(event.id, { categoryId: category.id }, STOCK * AUTO_FILL_ASSETS);
        }

        const responses = await Promise.all([autoFill(first.id), autoFill(second.id)]);

        expect(responses.map((r) => r.status)).toEqual([HTTP_OK, HTTP_OK]);
        for (const asset of assets) expect(await assetTotal(asset.id)).toBeLessThanOrEqual(STOCK);
      }
    });

    it('keeps a line within quantity when auto-fill races a reservations PUT', async () => {
      for (let round = 0; round < AUTO_FILL_RACE_ROUNDS; round += 1) {
        const { event, category, line } = await categoryScene();
        // Fewer free than the first asset, so auto-fill would not choose it on its own.
        const second = await makeAsset({ categoryId: category.id, quantity: SECOND_COUNT });

        const [filled, set] = await Promise.all([autoFill(event.id), put(event.id, line.id, second.id, SECOND_COUNT)]);

        expect(filled.status).toBe(HTTP_OK);
        expect([HTTP_OK, HTTP_CONFLICT]).toContain(set.status);
        expect(await coveredOf(line.id)).toBeLessThanOrEqual(LINE_QUANTITY);
      }
    });

    it('does not deadlock with deleting the same event', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      await makeAsset({ categoryId: category.id });
      // Stored in the reverse of id order: the delete walks stored order, auto-fill locks in id order.
      const lineId = (prefix) => `${prefix}-${event.id}`;
      for (const prefix of ['c', 'b', 'a']) {
        await makeLine(event.id, { id: lineId(prefix), categoryId: category.id }, 1);
      }
      const pause = () => new Promise((resolve) => { setTimeout(resolve, LOCK_WAIT_MS); });

      // Holding the middle line stops both requests halfway, each with a line the other needs.
      let filling;
      let deleting;
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "EventRequirement" WHERE "id" = ${lineId('b')} FOR UPDATE`;
        filling = autoFill(event.id).then((r) => r.status);
        await pause();
        deleting = request(app).delete(`/api/events/${event.id}`).set(auth).then((r) => r.status);
        await pause();
      });

      expect(await Promise.all([filling, deleting])).toEqual([HTTP_OK, HTTP_NO_CONTENT]);
    });
  });
});
