import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const UNKNOWN_ID = 'does-not-exist';
const STARTS = '2027-03-10T00:00:00.000Z';
const ENDS = '2027-03-12T00:00:00.000Z';
const GEAR_OUT = '2027-03-09T00:00:00.000Z';
const GEAR_BACK = '2027-03-13T00:00:00.000Z';
const BEFORE_STARTS = '2027-03-01T00:00:00.000Z';
const ONE_DAY_SHOW = '2027-12-12T00:00:00.000Z';
const SAME_DAY_GEAR_OUT = '2027-12-12T10:00:00.000Z';
const SHOW_ENDS_HOURS_EARLY = '2027-03-09T20:00:00.000Z';
const EVENT_ORDER_ERROR = 'The event ends before it starts';
const SAMPLE_VISIT_ORDER = 7;
const PARSED_VISIT_ORDER = 3;
const FRACTIONAL_VISIT_ORDER = 2.5;

describe('Event planning fields', () => {
  let auth;
  let eventIds;
  let warehouseIds;
  let categoryIds;

  beforeAll(async () => {
    auth = await login();
  });

  beforeEach(() => {
    eventIds = [];
    warehouseIds = [];
    categoryIds = [];
  });

  afterEach(async () => {
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
    // Children first: the parent relation is ON DELETE RESTRICT.
    await prisma.assetCategory.deleteMany({ where: { id: { in: categoryIds }, parentId: { not: null } } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: categoryIds } } });
  });

  const uniqueName = (prefix) => `${prefix} ${randomUUID()}`;

  async function createEvent(body = {}) {
    const response = await request(app)
      .post('/api/events')
      .set(auth)
      .send({ name: uniqueName('Fields event'), ...body });
    if (response.body.id) eventIds.push(response.body.id);
    return response;
  }

  async function readEvent(id) {
    const response = await request(app).get(`/api/events/${id}`).set(auth);
    expect(response.status).toBe(HTTP_OK);
    return response.body;
  }

  const putEvent = (id, body) => request(app).put(`/api/events/${id}`).set(auth).send(body);

  async function createScheduledEvent() {
    const created = await createEvent({
      startsAt: STARTS, endsAt: ENDS, gearOutAt: GEAR_OUT, gearBackAt: GEAR_BACK,
    });
    expect(created.status).toBe(HTTP_CREATED);
    return created.body;
  }

  describe('events', () => {
    it('persists gear dates on POST', async () => {
      const event = await createScheduledEvent();
      const stored = await readEvent(event.id);
      expect(new Date(stored.gearOutAt).toISOString()).toBe(GEAR_OUT);
      expect(new Date(stored.gearBackAt).toISOString()).toBe(GEAR_BACK);
      expect(new Date(stored.startsAt).toISOString()).toBe(STARTS);
    });

    it('keeps all four dates when PUT sends only name', async () => {
      const event = await createScheduledEvent();
      const name = uniqueName('Renamed event');
      expect((await putEvent(event.id, { name })).status).toBe(HTTP_OK);
      const stored = await readEvent(event.id);
      expect(stored.name).toBe(name);
      expect(new Date(stored.startsAt).toISOString()).toBe(STARTS);
      expect(new Date(stored.endsAt).toISOString()).toBe(ENDS);
      expect(new Date(stored.gearOutAt).toISOString()).toBe(GEAR_OUT);
      expect(new Date(stored.gearBackAt).toISOString()).toBe(GEAR_BACK);
    });

    it('clears gearOutAt when PUT sends an empty string', async () => {
      const event = await createScheduledEvent();
      expect((await putEvent(event.id, { gearOutAt: '' })).status).toBe(HTTP_OK);
      const stored = await readEvent(event.id);
      expect(stored.gearOutAt).toBeNull();
      expect(new Date(stored.gearBackAt).toISOString()).toBe(GEAR_BACK);
    });

    it('rejects an invalid date', async () => {
      const event = await createScheduledEvent();
      expect((await putEvent(event.id, { gearOutAt: 'not a date' })).status).toBe(HTTP_BAD_REQUEST);
      expect((await createEvent({ startsAt: 'nope' })).status).toBe(HTTP_BAD_REQUEST);
      expect(new Date((await readEvent(event.id)).gearOutAt).toISOString()).toBe(GEAR_OUT);
    });

    it('rejects gear back before gear out', async () => {
      const response = await createEvent({ gearOutAt: GEAR_BACK, gearBackAt: GEAR_OUT });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe('The gear window ends before it starts');
    });

    it('rejects endsAt before startsAt when there are no gear dates', async () => {
      const response = await createEvent({ startsAt: ENDS, endsAt: STARTS });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });

    it('rejects gearBackAt before the stored startsAt', async () => {
      const created = await createEvent({ startsAt: STARTS, endsAt: ENDS });
      const response = await putEvent(created.body.id, { gearBackAt: BEFORE_STARTS });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect((await readEvent(created.body.id)).gearBackAt).toBeNull();
    });

    it('accepts equal window ends', async () => {
      const response = await createEvent({ startsAt: STARTS, endsAt: STARTS });
      expect(response.status).toBe(HTTP_CREATED);
      expect(new Date((await readEvent(response.body.id)).endsAt).toISOString()).toBe(STARTS);
    });

    it('accepts a one-day show with only gear out set later that day', async () => {
      const response = await createEvent({
        startsAt: ONE_DAY_SHOW, endsAt: ONE_DAY_SHOW, gearOutAt: SAME_DAY_GEAR_OUT,
      });
      expect(response.status).toBe(HTTP_CREATED);
    });

    it('rejects a zero-length gear window', async () => {
      const response = await createEvent({ gearOutAt: GEAR_OUT, gearBackAt: GEAR_OUT });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe('The gear window ends before it starts');
    });

    it('rejects a show that ends hours before it starts', async () => {
      const response = await createEvent({ startsAt: STARTS, endsAt: SHOW_ENDS_HOURS_EARLY });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe(EVENT_ORDER_ERROR);
    });

    it('returns 404 when PUT targets an unknown id', async () => {
      expect((await putEvent(UNKNOWN_ID, { name: 'x' })).status).toBe(HTTP_NOT_FOUND);
    });
  });

  describe('warehouses', () => {
    async function createWarehouse(body = {}) {
      const response = await request(app)
        .post('/api/warehouses')
        .set(auth)
        .send({ name: uniqueName('Fields warehouse'), kind: 'indoor', ...body });
      if (response.body.id) warehouseIds.push(response.body.id);
      return response;
    }

    async function readWarehouse(id) {
      const response = await request(app).get(`/api/warehouses/${id}`).set(auth);
      expect(response.status).toBe(HTTP_OK);
      return response.body;
    }

    it('persists visitOrder 0 as 0', async () => {
      const response = await createWarehouse({ visitOrder: 0 });
      expect(response.status).toBe(HTTP_CREATED);
      expect((await readWarehouse(response.body.id)).visitOrder).toBe(0);
    });

    it('parses a numeric string', async () => {
      const response = await createWarehouse({ visitOrder: String(PARSED_VISIT_ORDER) });
      expect(response.status).toBe(HTTP_CREATED);
      expect((await readWarehouse(response.body.id)).visitOrder).toBe(PARSED_VISIT_ORDER);
    });

    for (const [label, value] of [
      ['a fraction', FRACTIONAL_VISIT_ORDER],
      ['non-numeric text', 'abc'],
      ['null', null],
    ]) {
      it(`rejects ${label}`, async () => {
        const created = await createWarehouse({ visitOrder: SAMPLE_VISIT_ORDER });
        const id = created.body.id;
        expect((await createWarehouse({ visitOrder: value })).status).toBe(HTTP_BAD_REQUEST);
        const put = await request(app).put(`/api/warehouses/${id}`).set(auth).send({ visitOrder: value });
        expect(put.status).toBe(HTTP_BAD_REQUEST);
        expect((await readWarehouse(id)).visitOrder).toBe(SAMPLE_VISIT_ORDER);
      });
    }

    it('keeps visitOrder when PUT omits it', async () => {
      const created = await createWarehouse({ visitOrder: SAMPLE_VISIT_ORDER });
      const name = uniqueName('Renamed warehouse');
      const put = await request(app).put(`/api/warehouses/${created.body.id}`).set(auth).send({ name });
      expect(put.status).toBe(HTTP_OK);
      expect(await readWarehouse(created.body.id)).toMatchObject({ name, visitOrder: SAMPLE_VISIT_ORDER });
    });
  });

  describe('categories', () => {
    async function createCategory(body = {}) {
      const response = await request(app)
        .post('/api/assetCategories')
        .set(auth)
        .send({ name: uniqueName('Fields category'), ...body });
      if (response.body.id) categoryIds.push(response.body.id);
      return response;
    }

    async function readCategory(id) {
      const response = await request(app).get(`/api/assetCategories/${id}`).set(auth);
      expect(response.status).toBe(HTTP_OK);
      return response.body;
    }

    const putCategory = (id, body) => request(app).put(`/api/assetCategories/${id}`).set(auth).send(body);

    it('persists a parent and returns its name', async () => {
      const parent = (await createCategory()).body;
      const child = await createCategory({ parentId: parent.id });
      expect(child.status).toBe(HTTP_CREATED);
      const stored = await readCategory(child.body.id);
      expect(stored.parentId).toBe(parent.id);
      expect(stored.parent).toEqual({ id: parent.id, name: parent.name });
    });

    it('clears the parent with an empty string', async () => {
      const parent = (await createCategory()).body;
      const child = (await createCategory({ parentId: parent.id })).body;
      expect((await putCategory(child.id, { parentId: '' })).status).toBe(HTTP_OK);
      const stored = await readCategory(child.id);
      expect(stored.parentId).toBeNull();
      expect(stored.parent).toBeNull();
    });

    it('rejects a category as its own parent', async () => {
      const category = (await createCategory()).body;
      expect((await putCategory(category.id, { parentId: category.id })).status).toBe(HTTP_BAD_REQUEST);
      expect((await readCategory(category.id)).parentId).toBeNull();
    });

    it('rejects a parent that would create a loop', async () => {
      const a = (await createCategory()).body;
      const b = (await createCategory({ parentId: a.id })).body;
      const response = await putCategory(a.id, { parentId: b.id });
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(response.body.error).toBe("A category can't be inside itself");
      expect((await readCategory(a.id)).parentId).toBeNull();
    });

    it('rejects an unknown parent', async () => {
      const category = (await createCategory()).body;
      const put = await putCategory(category.id, { parentId: UNKNOWN_ID });
      expect(put.status).toBe(HTTP_BAD_REQUEST);
      expect(put.body.error).toBe('Parent category not found');
      expect((await createCategory({ parentId: UNKNOWN_ID })).status).toBe(HTTP_BAD_REQUEST);
    });

    it('refuses to delete a parent that has a child', async () => {
      const parent = (await createCategory()).body;
      const child = (await createCategory({ parentId: parent.id })).body;
      const response = await request(app).delete(`/api/assetCategories/${parent.id}`).set(auth);
      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect((await readCategory(parent.id)).id).toBe(parent.id);
      expect((await readCategory(child.id)).parentId).toBe(parent.id);
    });
  });
});
