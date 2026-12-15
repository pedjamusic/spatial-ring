import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

async function getAuth() {
  const email = 'assets@test.com';
  const password = 'Test123!';
  const passwordHash = await bcrypt.hash(password, 8);
  
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { name: 'Test User', email, passwordHash },
  });

  const res = await request(app).post('/auth/login').send({ email, password });
  return { Authorization: `Bearer ${res.body.token}` };
}

describe('Assets CRUD', () => {
  it('GET /api/assets works', async () => {
    const auth = await getAuth();
    const res = await request(app).get('/api/assets').set(auth);
    expect(res.status).toBe(200);
  });

  it('POST /api/assets works', async () => {
    const auth = await getAuth();
    const res = await request(app)
      .post('/api/assets')
      .set(auth)
      .send({ name: 'Test Asset' });
    expect(res.status).toBe(201);
  });

  it('GET /api/assets includes availability fields', async () => {
    const auth = await getAuth();
    const created = await request(app)
      .post('/api/assets')
      .set(auth)
      .send({ name: 'Availability Asset', quantity: 3 });

    expect(created.status).toBe(201);

    const res = await request(app)
      .get('/api/assets?search=Availability Asset')
      .set(auth);

    expect(res.status).toBe(200);
    const asset = (res.body.data || []).find((row) => row.id === created.body.id);
    expect(asset).toBeDefined();
    expect(asset).toHaveProperty('availableQuantity', 3);
  });
});

// Rows are named per run and deleted by the ids this file created, because test files share one database.
const RUN = `assets-avail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ASSET_QUANTITY = 5;
const RESERVED_QUANTITY = 2;
const MOVEMENT_QUANTITY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

let auth;
let user;

let counter = 0;
const created = { movements: [], events: [], assets: [] };
const name = (label) => `${RUN}-${label}-${counter++}`;

afterEach(async () => {
  const { movements, events, assets } = created;
  await prisma.movement.deleteMany({ where: { id: { in: movements } } });
  // Its requirements and their reservations go with the event (schema cascade).
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await prisma.asset.deleteMany({ where: { id: { in: assets } } });
  for (const list of Object.values(created)) list.length = 0;
});

async function makeAsset(data = {}) {
  const a = await prisma.asset.create({ data: { name: name('asset'), quantity: ASSET_QUANTITY, ...data } });
  created.assets.push(a.id);
  return a;
}

async function makeEvent(dates) {
  const e = await prisma.event.create({ data: { name: name('event'), ...dates } });
  created.events.push(e.id);
  return e;
}

async function reserve(event, asset, quantity) {
  const req = await prisma.eventRequirement.create({ data: { eventId: event.id, assetId: asset.id, quantity } });
  await prisma.reservation.create({
    data: { requirementId: req.id, assetId: asset.id, quantity, createdById: user.id },
  });
}

async function availableOf(asset) {
  const res = await request(app).get(`/api/assets/${asset.id}`).set(auth);
  expect(res.status).toBe(200);
  return res.body.availableQuantity;
}

// An event whose gear window (gear out .. gear back) is the given offsets from now.
const eventAround = (startOffsetMs, endOffsetMs) => {
  const now = Date.now();
  return makeEvent({ gearOutAt: new Date(now + startOffsetMs), gearBackAt: new Date(now + endOffsetMs) });
};

describe('Asset availability comes from reservations', () => {
  beforeAll(async () => {
    auth = await login();
    user = await prisma.user.findUniqueOrThrow({ where: { email: 'tester@example.com' } });
  });

  it('subtracts a reservation on an event whose gear window contains now', async () => {
    const asset = await makeAsset();
    await reserve(await eventAround(-DAY_MS, DAY_MS), asset, RESERVED_QUANTITY);
    expect(await availableOf(asset)).toBe(ASSET_QUANTITY - RESERVED_QUANTITY);
  });

  it('ignores a reservation on a future event', async () => {
    const asset = await makeAsset();
    await reserve(await eventAround(DAY_MS, 2 * DAY_MS), asset, RESERVED_QUANTITY);
    expect(await availableOf(asset)).toBe(ASSET_QUANTITY);
  });

  it('ignores an old InUse movement', async () => {
    const asset = await makeAsset();
    const movement = await prisma.movement.create({
      data: {
        assetId: asset.id,
        type: 'InUse',
        quantity: MOVEMENT_QUANTITY,
        performedById: user.id,
        performedAt: new Date(Date.now() - DAY_MS),
      },
    });
    created.movements.push(movement.id);
    expect(await availableOf(asset)).toBe(ASSET_QUANTITY);
  });

  it('reports none free for an asset in Maintenance', async () => {
    const asset = await makeAsset({ status: 'Maintenance' });
    expect(await availableOf(asset)).toBe(0);
  });
});
