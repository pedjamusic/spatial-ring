import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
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

describe('Copying requirements from another event', () => {
  let auth;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { events: [], assets: [], categories: [] };

  beforeAll(async () => {
    auth = await login();
  });

  // Events first: their lines and reservations go with them, and both RESTRICT the gear.
  afterEach(async () => {
    await prisma.event.deleteMany({ where: { id: { in: created.events } } });
    await prisma.asset.deleteMany({ where: { id: { in: created.assets } } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: created.categories } } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;
  const requirementsUrl = (eventId) => `/api/events/${eventId}/requirements`;
  const sourcesUrl = (eventId) => `${requirementsUrl(eventId)}/copy-sources`;
  const copyUrl = (eventId) => `${requirementsUrl(eventId)}/copy-event`;
  const copyInto = (eventId, body) => request(app).post(copyUrl(eventId)).set(auth).send(body);

  async function makeEvent(data = {}) {
    const event = await prisma.event.create({ data: { name: unique('Copy event'), ...data } });
    created.events.push(event.id);
    return event;
  }

  async function makeAsset() {
    const asset = await prisma.asset.create({ data: { name: unique('Copy asset') } });
    created.assets.push(asset.id);
    return asset;
  }

  async function makeCategory() {
    const category = await prisma.assetCategory.create({ data: { name: unique('Copy category') } });
    created.categories.push(category.id);
    return category;
  }

  const makeLine = (eventId, data) =>
    prisma.eventRequirement.create({ data: { eventId, quantity: CRATES, ...data } });

  async function eventLines(eventId) {
    const response = await request(app).get(requirementsUrl(eventId)).set(auth);
    expect(response.status).toBe(HTTP_OK);
    return response.body.data;
  }

  it('copies the lines in the order of the source, without its reservations', async () => {
    const asset = await makeAsset();
    const category = await makeCategory();
    const source = await makeEvent({ startsAt: EARLIER, endsAt: LATER });
    // No dates: copying reserves nothing, so it must not need a gear window.
    const target = await makeEvent();
    // Inserted out of order, so insertion order can't pass for the order of the source.
    await makeLine(source.id, { assetId: asset.id, createdAt: LATEST });
    await makeLine(source.id, { categoryId: category.id, quantity: FLOOR_PIECES, notes: NOTE, createdAt: EARLIER });
    const reserved = await makeLine(source.id, { assetId: asset.id, quantity: RAISED_QUANTITY, createdAt: LATER });
    const user = await prisma.user.findFirstOrThrow({ where: { email: 'tester@example.com' } });
    await prisma.reservation.create({
      data: { requirementId: reserved.id, assetId: asset.id, quantity: CRATES, createdById: user.id },
    });
    const sourceBefore = await eventLines(source.id);

    const response = await copyInto(target.id, { sourceEventId: source.id });

    expect(response.status).toBe(HTTP_CREATED);
    expect(response.body).toEqual({ added: 3 });
    const lines = await eventLines(target.id);
    expect(lines.map(({ categoryId, assetId, quantity, notes }) => ({ categoryId, assetId, quantity, notes }))).toEqual([
      { categoryId: category.id, assetId: null, quantity: FLOOR_PIECES, notes: NOTE },
      { categoryId: null, assetId: asset.id, quantity: RAISED_QUANTITY, notes: null },
      { categoryId: null, assetId: asset.id, quantity: CRATES, notes: null },
    ]);
    for (const line of lines) expect(line).toMatchObject({ covered: 0, reservations: [] });
    // Each copy gets a later time than the one before, so the order doesn't hang on the ids.
    const times = lines.map((line) => Date.parse(line.createdAt));
    expect(times).toEqual([times[0], times[0] + 1, times[0] + 2]);
    expect(await eventLines(source.id)).toEqual(sourceBefore);
  });

  it('adds a new line instead of merging with one the event already lists', async () => {
    const asset = await makeAsset();
    const source = await makeEvent();
    const target = await makeEvent();
    await makeLine(source.id, { assetId: asset.id, quantity: RAISED_QUANTITY });
    await makeLine(target.id, { assetId: asset.id, quantity: LISTED_QUANTITY, notes: NOTE });
    const [listed] = await eventLines(target.id);

    await copyInto(target.id, { sourceEventId: source.id });

    const lines = await eventLines(target.id);
    expect(lines).toEqual([listed, expect.objectContaining({ assetId: asset.id, quantity: RAISED_QUANTITY })]);
  });

  it('refuses an empty source, an unknown one and the event itself, adding nothing', async () => {
    const category = await makeCategory();
    const empty = await makeEvent();
    const target = await makeEvent();
    await makeLine(target.id, { categoryId: category.id });
    const before = await eventLines(target.id);

    const fromEmpty = await copyInto(target.id, { sourceEventId: empty.id });
    const fromUnknown = await copyInto(target.id, { sourceEventId: UNKNOWN_ID });
    const fromItself = await copyInto(target.id, { sourceEventId: target.id });

    expect(fromEmpty.status).toBe(HTTP_CONFLICT);
    expect(fromEmpty.body.error).toBe('This event has no requirements to copy');
    expect(fromUnknown.status).toBe(HTTP_BAD_REQUEST);
    expect(fromUnknown.body.error).toBe('Source event not found');
    expect(fromItself.status).toBe(HTTP_BAD_REQUEST);
    expect(fromItself.body.error).toBe("An event can't be copied into itself");
    expect(await eventLines(target.id)).toEqual(before);
  });

  it.each(INVALID_REQUIRED_TEXT)('rejects the sourceEventId %j', async (sourceEventId) => {
    const target = await makeEvent();

    const response = await copyInto(target.id, { sourceEventId });

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(response.body.error).toBe('Source event is required');
  });

  it('lists the other events that have lines, newest first and undated last', async () => {
    const category = await makeCategory();
    const line = { categoryId: category.id };
    // Created in an order that is not the expected one, so ids can't pass for the sort.
    const undated = await makeEvent();
    const older = await makeEvent({ startsAt: EARLIER });
    const newest = await makeEvent({ startsAt: LATEST });
    const current = await makeEvent({ startsAt: LATER });
    await makeEvent({ startsAt: LATER }); // no lines, so it must not be listed
    for (const event of [undated, older, newest, current]) await makeLine(event.id, line);
    await makeLine(older.id, line);

    const response = await request(app).get(sourcesUrl(current.id)).set(auth);

    expect(response.status).toBe(HTTP_OK);
    // Other test files leave their own events in the shared database.
    const mine = response.body.data.filter((source) => created.events.includes(source.id));
    expect(mine).toEqual([
      { id: newest.id, name: newest.name, startsAt: LATEST.toISOString(), lines: 1 },
      { id: older.id, name: older.name, startsAt: EARLIER.toISOString(), lines: 2 },
      { id: undated.id, name: undated.name, startsAt: null, lines: 1 },
    ]);
  });

  it('answers 404 for an unknown event on both endpoints', async () => {
    const source = await makeEvent();

    const list = await request(app).get(sourcesUrl(UNKNOWN_ID)).set(auth);
    const copy = await copyInto(UNKNOWN_ID, { sourceEventId: source.id });

    for (const response of [list, copy]) {
      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(response.body.error).toBe('Event not found');
    }
  });

  it('refuses a caller who is not logged in on both endpoints', async () => {
    const source = await makeEvent();
    const target = await makeEvent();

    const list = await request(app).get(sourcesUrl(target.id));
    const copy = await request(app).post(copyUrl(target.id)).send({ sourceEventId: source.id });

    expect(list.status).toBe(HTTP_UNAUTHORIZED);
    expect(copy.status).toBe(HTTP_UNAUTHORIZED);
  });
});
