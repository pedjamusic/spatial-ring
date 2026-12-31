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
const STOCK = 5;
const OTHER_EVENT_HOLDS = 2;
const SIBLING_LINE_HOLDS = 1;
const THIS_LINE_HOLDS = 1;
const LARGE_LINE_QUANTITY = 20;
const LATE_FIRST = 2;
const LATE_SECOND = 1;
const LATE_OTHER = 1;
const MS_PER_DAY = 86_400_000;
const PAST_START_DAYS = -3;
const PAST_END_DAYS = -2;
const NEXT_START_DAYS = 1;
const NEXT_END_DAYS = 2;
// June 2027, whole days at 00:00 UTC. Windows are [start, end + 1 day).
const day = (n) => new Date(Date.UTC(2027, 5, n));
const SHOW_DATES = { startsAt: day(10), endsAt: day(12) };
const OVERLAPPING_DATES = { startsAt: day(11), endsAt: day(13) };
const LATER_DATES = { startsAt: day(20), endsAt: day(21) };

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
    // Ticks first: a movement restricts deleting its reservation.
    await prisma.movement.deleteMany({ where: { assetId: { in: assets } } });
    // Reservations seeded for a requirement the API created are found through the requirement.
    await prisma.reservation.deleteMany({
      where: { OR: [{ id: { in: reservations } }, { requirementId: { in: requirements } }] },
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
  const url = (eventId, id = '') => `/api/events/${eventId}/requirements${id ? `/${id}` : ''}`;

  async function makeEvent(dates = {}) {
    const event = await prisma.event.create({ data: { name: unique('Requirements event'), ...dates } });
    created.events.push(event.id);
    return event;
  }

  async function makeAsset(data = {}) {
    const asset = await prisma.asset.create({
      data: { name: unique('Req asset'), make: 'Shure', model: 'SM58', ...data },
    });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeCategory(parentId = null) {
    const category = await prisma.assetCategory.create({ data: { name: unique('Req category'), parentId } });
    created.categories.push(category.id);
    return category;
  }

  async function addLine(eventId, body) {
    const response = await request(app).post(url(eventId)).set(auth).send(body);
    if (response.body.id) created.requirements.push(response.body.id);
    return response;
  }

  async function seedReservation(requirementId, assetId, quantity, createdAt) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
    const reservation = await prisma.reservation.create({
      data: { requirementId, assetId, quantity, createdById: user.id, createdAt },
    });
    created.reservations.push(reservation.id);
    return reservation;
  }

  // Ticked out on the checklist, never ticked back.
  async function seedOut(reservation, eventId) {
    const { id: reservationId, assetId, quantity, createdById: performedById } = reservation;
    await prisma.movement.create({
      data: { reservationId, assetId, eventId, type: 'InUse', quantity, performedById },
    });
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

  describe('reservations on the line', () => {
    it('lists reservations oldest first with the asset summary, and reports hasGearWindow', async () => {
      const event = await makeEvent(SHOW_DATES);
      const older = await makeAsset({ name: unique('Older'), make: 'Shure', model: 'Beta 58', quantity: STOCK });
      const newer = await makeAsset({ name: unique('Newer'), quantity: STOCK });
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      // Seeded newest first, so only the ordering by createdAt can put them right.
      await seedReservation(line.body.id, newer.id, RESERVED_SECOND, new Date(Date.UTC(2027, 0, 2)));
      await seedReservation(line.body.id, older.id, RESERVED_FIRST, new Date(Date.UTC(2027, 0, 1)));

      const response = await request(app).get(url(event.id)).set(auth);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.hasGearWindow).toBe(true);
      expect(response.body.data[0].reservations).toEqual([
        { assetId: older.id, quantity: RESERVED_FIRST, asset: { id: older.id, name: older.name, make: 'Shure', model: 'Beta 58' }, ticked: false, notReturned: [] },
        { assetId: newer.id, quantity: RESERVED_SECOND, asset: { id: newer.id, name: newer.name, make: 'Shure', model: 'SM58' }, ticked: false, notReturned: [] },
      ]);
      expect(response.body.data[0].overbooked).toBe(false);
    });

    it('reports hasGearWindow false, and no overbooking, for an event without dates', async () => {
      const event = await makeEvent();
      const asset = await makeAsset({ quantity: 1 });
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      await seedReservation(line.body.id, asset.id, RESERVED_TOTAL);

      const response = await request(app).get(url(event.id)).set(auth);

      expect(response.body.hasGearWindow).toBe(false);
      expect(response.body.data[0]).toMatchObject({ covered: RESERVED_TOTAL, overbooked: false });
    });

    it('gives a new line empty reservations and overbooked false, and an updated line its reservations', async () => {
      const event = await makeEvent(SHOW_DATES);
      const asset = await makeAsset({ quantity: STOCK });
      const category = await makeCategory();

      const created = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      expect(created.body).toMatchObject({ reservations: [], overbooked: false });

      await seedReservation(created.body.id, asset.id, RESERVED_FIRST);
      const updated = await request(app).put(url(event.id, created.body.id)).set(auth).send({ notes: NOTE });
      expect(updated.body.reservations).toHaveLength(1);
      expect(updated.body.reservations[0]).toMatchObject({ assetId: asset.id, quantity: RESERVED_FIRST });
      expect(updated.body.overbooked).toBe(false);
    });
  });

  describe('overbooked', () => {
    // A dated event whose single line holds `held` units of a stock-5 asset.
    async function holdingScene(held, dates = SHOW_DATES) {
      const event = await makeEvent(dates);
      const asset = await makeAsset({ quantity: STOCK });
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(line.body.id, asset.id, held);
      return { event, asset, category, line: line.body };
    }

    const listed = async (eventId) => (await request(app).get(url(eventId)).set(auth)).body.data;

    it('is false when what the event holds fits the stock', async () => {
      const { event } = await holdingScene(STOCK);
      expect((await listed(event.id))[0].overbooked).toBe(false);
    });

    it('is false when a non-overlapping event holds the gear', async () => {
      const { event, asset, category } = await holdingScene(STOCK);
      const later = await makeEvent(LATER_DATES);
      const laterLine = await addLine(later.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(laterLine.body.id, asset.id, STOCK);

      expect((await listed(event.id))[0].overbooked).toBe(false);
    });

    it('turns true when the event is moved onto another event that holds the gear', async () => {
      const { event, asset, category } = await holdingScene(MICS_NEEDED);
      const later = await makeEvent(LATER_DATES);
      const laterLine = await addLine(later.id, { categoryId: category.id, quantity: MICS_NEEDED });
      await seedReservation(laterLine.body.id, asset.id, MICS_NEEDED);
      expect((await listed(event.id))[0].overbooked).toBe(false);

      const moved = await request(app)
        .put(`/api/events/${event.id}`)
        .set(auth)
        .send({ startsAt: LATER_DATES.startsAt.toISOString(), endsAt: LATER_DATES.endsAt.toISOString() });
      expect(moved.status).toBe(HTTP_OK);

      expect((await listed(event.id))[0].overbooked).toBe(true);
    });

    it('turns true when the asset goes to Maintenance', async () => {
      const { event, asset } = await holdingScene(RESERVED_FIRST);
      await prisma.asset.update({ where: { id: asset.id }, data: { status: 'Maintenance' } });

      expect((await listed(event.id))[0].overbooked).toBe(true);
    });

    it('is true on both lines when two lines of one event together exceed what is free', async () => {
      const { event, asset, category, line } = await holdingScene(RESERVED_SECOND, OVERLAPPING_DATES);
      const second = await addLine(event.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(second.body.id, asset.id, RESERVED_SECOND);
      // Another event takes 2 of 5 in the same window: 3 are free to this event, which holds 2 + 2.
      const other = await makeEvent(SHOW_DATES);
      const otherLine = await addLine(other.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(otherLine.body.id, asset.id, OTHER_EVENT_HOLDS);

      const lines = await listed(event.id);
      expect(lines.map((l) => l.overbooked)).toEqual([true, true]);

      // A single-line endpoint sums over the whole event too, not just its own line.
      const updated = await request(app).put(url(event.id, line.id)).set(auth).send({ notes: NOTE });
      expect(updated.body.overbooked).toBe(true);
    });
  });

  describe('not ticked back', () => {
    const daysFromNow = (days) => new Date(Date.now() + days * MS_PER_DAY);

    it('gives one reason per earlier event, and none on a reservation that still fits', async () => {
      const past = await makeEvent({ startsAt: daysFromNow(PAST_START_DAYS), endsAt: daysFromNow(PAST_END_DAYS) });
      const next = await makeEvent({ startsAt: daysFromNow(NEXT_START_DAYS), endsAt: daysFromNow(NEXT_END_DAYS) });
      const category = await makeCategory();
      const short = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const fine = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const first = await addLine(past.id, { categoryId: category.id, quantity: STOCK });
      const second = await addLine(past.id, { categoryId: category.id, quantity: STOCK });
      await seedOut(await seedReservation(first.body.id, short.id, LATE_FIRST), past.id);
      await seedOut(await seedReservation(second.body.id, short.id, LATE_SECOND), past.id);
      await seedOut(await seedReservation(first.body.id, fine.id, LATE_OTHER), past.id);
      const line = await addLine(next.id, { categoryId: category.id, quantity: LARGE_LINE_QUANTITY });
      // One more than the past event left behind.
      await seedReservation(line.body.id, short.id, STOCK - LATE_FIRST - LATE_SECOND + 1);
      await seedReservation(line.body.id, fine.id, RESERVED_FIRST);
      const notReturned = [{ event: { id: past.id, name: past.name }, quantity: LATE_FIRST + LATE_SECOND }];

      const listed = await request(app).get(url(next.id)).set(auth);
      const candidates = await request(app).get(`${url(next.id, line.body.id)}/candidates`).set(auth);
      const listedPast = await request(app).get(url(past.id)).set(auth);

      // Only the past event's gear was ticked on a checklist.
      expect(listedPast.body.data.flatMap((l) => l.reservations.map((r) => r.ticked))).toEqual([true, true, true]);
      expect(listed.body.data[0].reservations.map((r) => r.ticked)).toEqual([false, false]);
      const [{ overbooked, reservations }] = listed.body.data;
      expect(overbooked).toBe(true);
      const reasons = Object.fromEntries(reservations.map((r) => [r.assetId, r.notReturned]));
      expect(reasons).toEqual({ [short.id]: notReturned, [fine.id]: [] });
      expect(candidates.body.data.find((a) => a.id === short.id).notReturned).toEqual(notReturned);
    });
  });

  describe('candidates', () => {
    const candidatesUrl = (eventId, lineId) => `${url(eventId, lineId)}/candidates`;
    const getCandidates = (eventId, lineId) => request(app).get(candidatesUrl(eventId, lineId)).set(auth);
    const reserve = (eventId, lineId, assetId, quantity) =>
      request(app).put(`${url(eventId, lineId)}/reservations/${assetId}`).set(auth).send({ quantity });

    it('lists the assets of the category and its sub-categories, and no others', async () => {
      const event = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      const child = await makeCategory(category.id);
      const inCategory = await makeAsset({ categoryId: category.id });
      const inChild = await makeAsset({ categoryId: child.id });
      const elsewhere = await makeCategory();
      await makeAsset({ categoryId: elsewhere.id });
      await makeAsset();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await getCandidates(event.id, line.body.id);

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.data.map((a) => a.id).sort()).toEqual([inCategory.id, inChild.id].sort());
      expect(response.body.data[0]).toEqual({
        id: expect.any(String), name: expect.any(String), make: 'Shure', model: 'SM58', free: 1, reserved: 0, notReturned: [],
      });
    });

    it('puts the requested asset first on an asset line, then substitutes by free, name and id', async () => {
      const event = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      // Wanted has nothing free (all held by an overlapping event) and still comes first.
      const wanted = await makeAsset({ categoryId: category.id, name: unique('Z wanted'), quantity: STOCK });
      const mostFree = await makeAsset({ categoryId: category.id, name: unique('B most'), quantity: STOCK });
      const alsoMost = await makeAsset({ categoryId: category.id, name: unique('A most'), quantity: STOCK });
      const lessFree = await makeAsset({ categoryId: category.id, name: unique('A less'), quantity: OTHER_EVENT_HOLDS });
      const sameName = unique('Same name');
      const twinOne = await makeAsset({ categoryId: category.id, name: sameName, quantity: 1 });
      const twinTwo = await makeAsset({ categoryId: category.id, name: sameName, quantity: 1 });
      const other = await makeEvent(OVERLAPPING_DATES);
      const otherLine = await addLine(other.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(otherLine.body.id, wanted.id, STOCK);
      const line = await addLine(event.id, { assetId: wanted.id, quantity: MICS_NEEDED });

      const response = await getCandidates(event.id, line.body.id);

      const twins = [twinOne.id, twinTwo.id].sort((a, b) => a.localeCompare(b));
      expect(response.body.data.map((a) => a.id)).toEqual([wanted.id, alsoMost.id, mostFree.id, lessFree.id, ...twins]);
      expect(response.body.data[0]).toMatchObject({ id: wanted.id, free: 0 });
    });

    it('lists only that asset when an asset line has an asset without a category', async () => {
      const event = await makeEvent(SHOW_DATES);
      const wanted = await makeAsset();
      await makeAsset();
      const line = await addLine(event.id, { assetId: wanted.id, quantity: MICS_NEEDED });

      const response = await getCandidates(event.id, line.body.id);

      expect(response.body.data.map((a) => a.id)).toEqual([wanted.id]);
    });

    it('counts an overlapping event and this event\'s other line as taken, and reports what this line holds', async () => {
      const event = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      const asset = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const untouched = await makeAsset({ categoryId: category.id, quantity: STOCK });
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      const sibling = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });
      const other = await makeEvent(OVERLAPPING_DATES);
      const otherLine = await addLine(other.id, { categoryId: category.id, quantity: STOCK });
      await seedReservation(otherLine.body.id, asset.id, OTHER_EVENT_HOLDS);
      await seedReservation(sibling.body.id, asset.id, SIBLING_LINE_HOLDS);
      await seedReservation(line.body.id, asset.id, THIS_LINE_HOLDS);

      const response = await getCandidates(event.id, line.body.id);

      const byId = Object.fromEntries(response.body.data.map((a) => [a.id, a]));
      expect(byId[asset.id]).toMatchObject({
        free: STOCK - OTHER_EVENT_HOLDS - SIBLING_LINE_HOLDS - THIS_LINE_HOLDS,
        reserved: THIS_LINE_HOLDS,
      });
      expect(byId[untouched.id]).toMatchObject({ free: STOCK, reserved: 0 });
    });

    it('includes assets with nothing free', async () => {
      const event = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      const broken = await makeAsset({ categoryId: category.id, status: 'Maintenance' });
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await getCandidates(event.id, line.body.id);

      expect(response.body.data).toEqual([expect.objectContaining({ id: broken.id, free: 0, reserved: 0 })]);
    });

    it('answers 404 for a line under another event', async () => {
      const event = await makeEvent(SHOW_DATES);
      const other = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await getCandidates(other.id, line.body.id);

      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(response.body.error).toBe('Requirement not found');
    });

    it('answers 409 when the event has no dates', async () => {
      const event = await makeEvent();
      const category = await makeCategory();
      const line = await addLine(event.id, { categoryId: category.id, quantity: MICS_NEEDED });

      const response = await getCandidates(event.id, line.body.id);

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body.error).toBe('Give the event dates before reserving gear');
    });

    it('agrees with the reservations PUT: reserved + free is accepted and one more is a 409', async () => {
      const event = await makeEvent(SHOW_DATES);
      const category = await makeCategory();
      const asset = await makeAsset({ categoryId: category.id, quantity: STOCK });
      // A line quantity far above the stock, so stock is the only limit.
      const line = await addLine(event.id, { categoryId: category.id, quantity: LARGE_LINE_QUANTITY });
      const sibling = await addLine(event.id, { categoryId: category.id, quantity: LARGE_LINE_QUANTITY });
      const other = await makeEvent(OVERLAPPING_DATES);
      const otherLine = await addLine(other.id, { categoryId: category.id, quantity: LARGE_LINE_QUANTITY });
      await seedReservation(otherLine.body.id, asset.id, OTHER_EVENT_HOLDS);
      await seedReservation(sibling.body.id, asset.id, SIBLING_LINE_HOLDS);
      await seedReservation(line.body.id, asset.id, THIS_LINE_HOLDS);

      const [candidate] = (await getCandidates(event.id, line.body.id)).body.data;
      const allowed = candidate.reserved + candidate.free;

      expect((await reserve(event.id, line.body.id, asset.id, allowed + 1)).status).toBe(HTTP_CONFLICT);
      expect((await reserve(event.id, line.body.id, asset.id, allowed)).status).toBe(HTTP_OK);
      const after = (await getCandidates(event.id, line.body.id)).body.data[0];
      expect(after).toMatchObject({ free: 0, reserved: allowed });
    });
  });
});
