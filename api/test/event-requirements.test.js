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
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const UNKNOWN_ID = 'does-not-exist';
const TESTER_EMAIL = 'tester@example.com';
const MICS_NEEDED = 4;
const CABLES_NEEDED = 6;
const RESERVED_FIRST = 1;
const RESERVED_SECOND = 2;
const RESERVED_TOTAL = RESERVED_FIRST + RESERVED_SECOND;
const BELOW_COVERED = RESERVED_TOTAL - 1;
const RAISED_QUANTITY = 9;
const NOTE = 'Stage left';
const INVALID_QUANTITIES = [0, -1, 1.5, 'abc', null];

describe('Event requirements API', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { reservations: [], requirements: [], events: [], assets: [], categories: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Children first: the foreign keys are RESTRICT.
  afterEach(async () => {
    const { reservations, requirements, events, assets, categories } = created;
    // Reservations seeded for a requirement the API created are found through the requirement.
    await prisma.reservation.deleteMany({
      where: { OR: [{ id: { in: reservations } }, { requirementId: { in: requirements } }] },
    });
    await prisma.eventRequirement.deleteMany({
      where: { OR: [{ id: { in: requirements } }, { eventId: { in: events } }] },
    });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.asset.deleteMany({ where: { id: { in: assets } } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: categories } } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const url = (eventId, id = '') => `/api/events/${eventId}/requirements${id ? `/${id}` : ''}`;

  async function makeEvent() {
    const event = await prisma.event.create({ data: { name: unique('Requirements event') } });
    created.events.push(event.id);
    return event;
  }

  async function makeAsset() {
    const asset = await prisma.asset.create({ data: { name: unique('Req asset'), make: 'Shure', model: 'SM58' } });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeCategory() {
    const category = await prisma.assetCategory.create({ data: { name: unique('Req category') } });
    created.categories.push(category.id);
    return category;
  }

  async function addLine(eventId, body) {
    const response = await request(app).post(url(eventId)).set(auth).send(body);
    if (response.body.id) created.requirements.push(response.body.id);
    return response;
  }

  async function seedReservation(requirementId, assetId, quantity) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
    const reservation = await prisma.reservation.create({
      data: { requirementId, assetId, quantity, createdById: user.id },
    });
    created.reservations.push(reservation.id);
    return reservation;
  }

  const lineCount = (eventId) => prisma.eventRequirement.count({ where: { eventId } });

  describe('create and list', () => {
    it('creates a category line with the full line shape', async () => {
      const event = await makeEvent();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED, notes: NOTE });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toMatchObject({
        eventId: event.id,
        categoryId: category.id,
        assetId: null,
        quantity: MICS_NEEDED,
        notes: NOTE,
        category: { id: category.id, name: category.name },
        asset: null,
        covered: 0,
      });
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: response.body.id } });
      expect(stored).toMatchObject({ eventId: event.id, categoryId: category.id, quantity: MICS_NEEDED });
    });

    it('creates an asset line with the asset summary', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();

      const response = await addLine(event.id, { assetId: asset.id, quantity: CABLES_NEEDED });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body).toMatchObject({
        categoryId: null,
        assetId: asset.id,
        quantity: CABLES_NEEDED,
        notes: null,
        category: null,
        asset: { id: asset.id, name: asset.name, make: 'Shure', model: 'SM58' },
        covered: 0,
      });
    });

    it('treats an empty-string target as absent', async () => {
      const event = await makeEvent();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id, assetId: '', quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body.assetId).toBeNull();
    });

    it('lists lines oldest first with covered summed from reservations', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();
      const first = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      const second = await addLine(event.id, { assetId: asset.id, quantity: CABLES_NEEDED });
      const spare = await makeAsset();
      await seedReservation(first.body.id, asset.id, RESERVED_FIRST);
      await seedReservation(first.body.id, spare.id, RESERVED_SECOND);

      const response = await request(app).get(url(event.id)).set(auth);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.data.map((line) => line.id)).toEqual([first.body.id, second.body.id]);
      expect(response.body.data[0].covered).toBe(RESERVED_TOTAL);
      expect(response.body.data[1].covered).toBe(0);
    });

    it('lists only the lines of the requested event', async () => {
      const event = await makeEvent();
      const other = await makeEvent();
      const category = await makeCategory();
      await addLine(other.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app).get(url(event.id)).set(auth);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.data).toEqual([]);
    });

    it('lets an event without dates hold lines', async () => {
      const event = await makeEvent();
      expect(event.startsAt).toBeNull();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_CREATED);
    });

    it('allows the same target twice on one event', async () => {
      const event = await makeEvent();
      const category = await makeCategory();

      await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      const second = await addLine(event.id, { categoryId: category.id, quantity: CABLES_NEEDED });

      expect(second.status).toBe(HTTP_CREATED);
      expect(await lineCount(event.id)).toBe(2);
    });
  });

  describe('create validation', () => {
    it('rejects a line with both a category and an asset, writing nothing', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id, assetId: asset.id, quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });

    it('rejects a line with neither a category nor an asset, writing nothing', async () => {
      const event = await makeEvent();

      const response = await addLine(event.id, { quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });

    it.each(INVALID_QUANTITIES)('rejects quantity %j', async (quantity) => {
      const event = await makeEvent();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id, quantity });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });

    it('rejects a missing quantity', async () => {
      const event = await makeEvent();
      const category = await makeCategory();

      const response = await addLine(event.id, { categoryId: category.id });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });

    it('rejects an unknown category', async () => {
      const event = await makeEvent();

      const response = await addLine(event.id, { categoryId: UNKNOWN_ID, quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });

    it('rejects an unknown asset', async () => {
      const event = await makeEvent();

      const response = await addLine(event.id, { assetId: UNKNOWN_ID, quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await lineCount(event.id)).toBe(0);
    });
  });

  describe('unknown event', () => {
    it('answers 404 to GET', async () => {
      const response = await request(app).get(url(UNKNOWN_ID)).set(auth);
      expect(response.status).toBe(HTTP_NOT_FOUND);
    });

    it('answers 404 to POST', async () => {
      const category = await makeCategory();

      const response = await addLine(UNKNOWN_ID, { categoryId: category.id, quantity: MICS_NEEDED });

      expect(response.status).toBe(HTTP_NOT_FOUND);
    });
  });

  describe('update', () => {
    it('changes quantity and notes', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app)
        .put(url(event.id, line.body.id))
        .set(auth)
        .send({ quantity: RAISED_QUANTITY, notes: NOTE });

      expect(response.status).toBe(HTTP_OK);
      expect(response.body).toMatchObject({ id: line.body.id, quantity: RAISED_QUANTITY, notes: NOTE, covered: 0 });
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.body.id } });
      expect(stored).toMatchObject({ quantity: RAISED_QUANTITY, notes: NOTE });
    });

    it('keeps the stored notes when notes is omitted, and clears them with null', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED, notes: NOTE });

      const kept = await request(app).put(url(event.id, line.body.id)).set(auth).send({ quantity: RAISED_QUANTITY });
      expect(kept.status).toBe(HTTP_OK);
      expect(kept.body.notes).toBe(NOTE);

      const cleared = await request(app).put(url(event.id, line.body.id)).set(auth).send({ notes: null });
      expect(cleared.status).toBe(HTTP_OK);
      expect(cleared.body.notes).toBeNull();
      expect(cleared.body.quantity).toBe(RAISED_QUANTITY);
    });

    it.each(['categoryId', 'assetId'])('rejects a %s key, leaving the line unchanged', async (key) => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app)
        .put(url(event.id, line.body.id))
        .set(auth)
        .send({ [key]: asset.id, quantity: RAISED_QUANTITY });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.body.id } });
      expect(stored).toMatchObject({ categoryId: category.id, assetId: null, quantity: MICS_NEEDED });
    });

    it.each(INVALID_QUANTITIES)('rejects quantity %j', async (quantity) => {
      const event = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app).put(url(event.id, line.body.id)).set(auth).send({ quantity });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.body.id } });
      expect(stored.quantity).toBe(MICS_NEEDED);
    });

    it('answers 409 when quantity drops below what is reserved, leaving the quantity unchanged', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      await seedReservation(line.body.id, asset.id, RESERVED_TOTAL);

      const response = await request(app)
        .put(url(event.id, line.body.id))
        .set(auth)
        .send({ quantity: BELOW_COVERED, notes: NOTE });

      expect(response.status).toBe(HTTP_CONFLICT);
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.body.id } });
      expect(stored).toMatchObject({ quantity: MICS_NEEDED, notes: null });
    });

    it('accepts a quantity equal to what is reserved', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      await seedReservation(line.body.id, asset.id, RESERVED_TOTAL);

      const response = await request(app).put(url(event.id, line.body.id)).set(auth).send({ quantity: RESERVED_TOTAL });

      expect(response.status).toBe(HTTP_OK);
      expect(response.body).toMatchObject({ quantity: RESERVED_TOTAL, covered: RESERVED_TOTAL });
    });

    it('answers 404 for a line under another event', async () => {
      const event = await makeEvent();
      const other = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app)
        .put(url(other.id, line.body.id))
        .set(auth)
        .send({ quantity: RAISED_QUANTITY });

      expect(response.status).toBe(HTTP_NOT_FOUND);
      const stored = await prisma.eventRequirement.findUniqueOrThrow({ where: { id: line.body.id } });
      expect(stored.quantity).toBe(MICS_NEEDED);
    });
  });

  describe('delete', () => {
    it('removes the line and its reservations', async () => {
      const event = await makeEvent();
      const asset = await makeAsset();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      const reservation = await seedReservation(line.body.id, asset.id, RESERVED_FIRST);

      const response = await request(app).delete(url(event.id, line.body.id)).set(auth);

      expect(response.status).toBe(HTTP_NO_CONTENT);
      expect(await prisma.eventRequirement.findUnique({ where: { id: line.body.id } })).toBeNull();
      expect(await prisma.reservation.findUnique({ where: { id: reservation.id } })).toBeNull();
      expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
    });

    it('answers 404 for a line under another event, keeping the line', async () => {
      const event = await makeEvent();
      const other = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await request(app).delete(url(other.id, line.body.id)).set(auth);

      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(await prisma.eventRequirement.findUnique({ where: { id: line.body.id } })).not.toBeNull();
    });
  });
});
