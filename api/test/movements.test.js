import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const TESTER_EMAIL = 'tester@example.com';
const OTHER_EMAIL = 'movements-other@test.com';
const QUANTITY = 3;
const NEW_QUANTITY = 5;
const NOW_TOLERANCE_MS = 60_000;
const PERFORMED_AT = '2027-06-10T09:00:00.000Z';
const EXPECTED_RETURN_AT = '2027-06-12T18:00:00.000Z';
const NEW_PERFORMED_AT = '2027-07-01T09:00:00.000Z';
const NEW_EXPECTED_RETURN_AT = '2027-07-03T18:00:00.000Z';

describe('Movements API', () => {
  let auth;
  let tester;
  let other;
  let asset;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const movementIds = [];

  beforeAll(async () => {
    auth = await login();
    tester = await prisma.user.findUnique({ where: { email: TESTER_EMAIL } });
    other = await prisma.user.upsert({
      where: { email: OTHER_EMAIL },
      update: {},
      create: { name: 'Other', email: OTHER_EMAIL, passwordHash: await bcrypt.hash('Test123!', 8) },
    });
    asset = await prisma.asset.create({ data: { name: `movements-test-${Date.now()}` } });
  });

  afterEach(async () => {
    await prisma.movement.deleteMany({ where: { id: { in: movementIds.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.asset.delete({ where: { id: asset.id } });
  });

  async function post(body) {
    const res = await request(app).post('/api/movements').set(auth)
      .send({ assetId: asset.id, type: 'Stored', quantity: QUANTITY, ...body });
    if (res.body.id) movementIds.push(res.body.id);
    return res;
  }

  const put = (id, body) => request(app).put(`/api/movements/${id}`).set(auth).send(body);
  const stored = (id) => prisma.movement.findUnique({ where: { id } });

  it('records the logged-in user as author on create, ignoring the body', async () => {
    const res = await post({ performedById: other.id });
    expect(res.status).toBe(HTTP_CREATED);
    expect((await stored(res.body.id)).performedById).toBe(tester.id);
  });

  it('keeps the author on edit, ignoring the body', async () => {
    const row = await prisma.movement.create({
      data: { assetId: asset.id, type: 'Stored', quantity: QUANTITY, performedById: other.id },
    });
    movementIds.push(row.id);
    const res = await put(row.id, { performedById: tester.id, notes: 'edited' });
    expect(res.status).toBe(HTTP_OK);
    const after = await stored(row.id);
    expect(after.performedById).toBe(other.id);
    expect(after.notes).toBe('edited');
  });

  it('saves both dates on create and on edit', async () => {
    const res = await post({ performedAt: PERFORMED_AT, expectedReturnAt: EXPECTED_RETURN_AT });
    expect(res.status).toBe(HTTP_CREATED);
    const created = await stored(res.body.id);
    expect(created.performedAt.toISOString()).toBe(PERFORMED_AT);
    expect(created.expectedReturnAt.toISOString()).toBe(EXPECTED_RETURN_AT);

    const edit = await put(res.body.id, {
      quantity: NEW_QUANTITY,
      performedAt: NEW_PERFORMED_AT,
      expectedReturnAt: NEW_EXPECTED_RETURN_AT,
    });
    expect(edit.status).toBe(HTTP_OK);
    const edited = await stored(res.body.id);
    expect(edited.quantity).toBe(NEW_QUANTITY);
    expect(edited.performedAt.toISOString()).toBe(NEW_PERFORMED_AT);
    expect(edited.expectedReturnAt.toISOString()).toBe(NEW_EXPECTED_RETURN_AT);
  });

  it.each(['', null])('treats a blank performedAt (%j) on create as now', async (blank) => {
    const res = await post({ performedAt: blank });
    expect(res.status).toBe(HTTP_CREATED);
    const { performedAt } = await stored(res.body.id);
    expect(Math.abs(performedAt.getTime() - Date.now())).toBeLessThan(NOW_TOLERANCE_MS);
  });

  it.each(['', null])('rejects a blank performedAt (%j) on edit and leaves the row unchanged', async (blank) => {
    const res = await post({ performedAt: PERFORMED_AT });
    const edit = await put(res.body.id, { performedAt: blank, notes: 'nope' });
    expect(edit.status).toBe(HTTP_BAD_REQUEST);
    expect(edit.body.error).toBe("Performed at can't be empty");
    const after = await stored(res.body.id);
    expect(after.performedAt.toISOString()).toBe(PERFORMED_AT);
    expect(after.notes).toBeNull();
  });

  it('clears expectedReturnAt when it is blank', async () => {
    const res = await post({ expectedReturnAt: EXPECTED_RETURN_AT });
    const edit = await put(res.body.id, { expectedReturnAt: '' });
    expect(edit.status).toBe(HTTP_OK);
    expect((await stored(res.body.id)).expectedReturnAt).toBeNull();
  });

  it('saves a blank event as no event, on create and on edit', async () => {
    const blank = await post({ eventId: '' });
    expect(blank.status).toBe(HTTP_CREATED);
    expect((await stored(blank.body.id)).eventId).toBeNull();

    const event = await prisma.event.create({ data: { name: `movements-test-${Date.now()}` } });
    try {
      const res = await post({ eventId: event.id });
      expect((await stored(res.body.id)).eventId).toBe(event.id);
      const edit = await put(res.body.id, { eventId: '' });
      expect(edit.status).toBe(HTTP_OK);
      expect((await stored(res.body.id)).eventId).toBeNull();
    } finally {
      await prisma.movement.deleteMany({ where: { eventId: event.id } });
      await prisma.event.delete({ where: { id: event.id } });
    }
  });

  it('answers 400 with a message for an invalid date', async () => {
    const created = await post({ performedAt: 'not a date' });
    expect(created.status).toBe(HTTP_BAD_REQUEST);
    expect(created.body.error).toBe('Performed at must be a valid date or null');

    const row = await post({});
    const edit = await put(row.body.id, { expectedReturnAt: 'not a date' });
    expect(edit.status).toBe(HTTP_BAD_REQUEST);
    expect(edit.body.error).toBe('Expected return must be a valid date or null');
  });

  it('keeps quantity, dates and author on a notes-only edit', async () => {
    const res = await post({ performedAt: PERFORMED_AT, expectedReturnAt: EXPECTED_RETURN_AT });
    const edit = await put(res.body.id, { notes: 'only notes' });
    expect(edit.status).toBe(HTTP_OK);
    const after = await stored(res.body.id);
    expect(after.notes).toBe('only notes');
    expect(after.quantity).toBe(QUANTITY);
    expect(after.performedAt.toISOString()).toBe(PERFORMED_AT);
    expect(after.expectedReturnAt.toISOString()).toBe(EXPECTED_RETURN_AT);
    expect(after.performedById).toBe(tester.id);
  });
});
