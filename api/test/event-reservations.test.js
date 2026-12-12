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
const INVALID_QUANTITIES = [0, -1, 1.5, 'abc', null];
// June 2027, whole days at 00:00 UTC. Windows are [start, end + 1 day).
const day = (n) => new Date(Date.UTC(2027, 5, n));
const SHOW_DATES = { startsAt: day(10), endsAt: day(12) };

describe('Event reservations API', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { requirements: [], events: [], assets: [], categories: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Children first: the foreign keys are RESTRICT. Reservations go with their requirement (cascade).
  afterEach(async () => {
    const { requirements, events, assets, categories } = created;
    await prisma.reservation.deleteMany({
      where: { OR: [{ requirementId: { in: requirements } }, { assetId: { in: assets } }, { requirement: { eventId: { in: events } } }] },
    });
    await prisma.eventRequirement.deleteMany({
      where: { OR: [{ id: { in: requirements } }, { eventId: { in: events } }] },
    });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.asset.deleteMany({ where: { id: { in: assets } } });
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
  async function categoryScene() {
    const event = await makeEvent();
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
});
