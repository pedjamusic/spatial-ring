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
const COUPLERS = 4;
const RAISED_QUANTITY = 9;
const SECOND_PAGE = 2;
const INVALID_IDS = [undefined, '', null, 7];
const INVALID_QUANTITIES = [undefined, null, '', 0, -1, 1.5, 'four'];
const INVALID_BOOLEANS = [null, '', 'true', 'false', 0, 1];

describe('Accessory rules API', () => {
  let auth;
  // Asset ids this file created; cleanup deletes only these because test files share one database.
  const created = [];

  beforeAll(async () => {
    auth = await login();
  });

  // Rules first: they RESTRICT the accessory.
  afterEach(async () => {
    await prisma.accessoryRule.deleteMany({
      where: { OR: [{ assetId: { in: created } }, { accessoryId: { in: created } }] },
    });
    await prisma.asset.deleteMany({ where: { id: { in: created } } });
    created.length = 0;
  });

  const ruleUrl = (id = '') => `/api/accessoryRules${id ? `/${id}` : ''}`;

  async function makeAsset(prefix = 'Rule asset') {
    const asset = await prisma.asset.create({ data: { name: `${prefix} ${randomUUID()}` } });
    created.push(asset.id);
    return asset;
  }

  async function makeRule(data = {}) {
    const assetId = data.assetId ?? (await makeAsset()).id;
    const accessoryId = data.accessoryId ?? (await makeAsset()).id;
    return prisma.accessoryRule.create({ data: { quantity: COUPLERS, ...data, assetId, accessoryId } });
  }

  async function newRuleBody() {
    const asset = await makeAsset();
    const accessory = await makeAsset();
    return { assetId: asset.id, accessoryId: accessory.id, quantity: COUPLERS };
  }

  const addRule = (body) => request(app).post(ruleUrl()).set(auth).send(body);
  const changeRule = (id, body) => request(app).put(ruleUrl(id)).set(auth).send(body);
  const readRule = (id) => request(app).get(ruleUrl(id)).set(auth);
  const listRules = (query) => request(app).get(ruleUrl()).query(query).set(auth);
  const storedRule = (id) => prisma.accessoryRule.findUnique({ where: { id } });
  const rulesOf = (assetId) => prisma.accessoryRule.count({ where: { assetId } });

  it('refuses a caller who is not logged in', async () => {
    const rule = await makeRule();

    expect((await request(app).get(ruleUrl())).status).toBe(HTTP_UNAUTHORIZED);
    expect((await request(app).delete(ruleUrl(rule.id))).status).toBe(HTTP_UNAUTHORIZED);
    expect(await storedRule(rule.id)).not.toBeNull();
  });

  it('creates a per-piece rule by default and reads it back with both names', async () => {
    const asset = await makeAsset('Truss');
    const accessory = await makeAsset('Coupler');

    const response = await addRule({ assetId: asset.id, accessoryId: accessory.id, quantity: COUPLERS });

    expect(response.status).toBe(HTTP_CREATED);
    expect(response.body).toMatchObject({
      assetId: asset.id,
      accessoryId: accessory.id,
      quantity: COUPLERS,
      oncePerEvent: false,
    });
    expect(response.body.asset).toEqual({ id: asset.id, name: asset.name });
    expect(response.body.accessory).toEqual({ id: accessory.id, name: accessory.name });
    const read = await readRule(response.body.id);
    expect(read.status).toBe(HTTP_OK);
    expect(read.body).toEqual(response.body);
  });

  it('creates a once-per-event rule', async () => {
    const response = await addRule({ ...(await newRuleBody()), oncePerEvent: true });

    expect(response.status).toBe(HTTP_CREATED);
    expect(response.body.oncePerEvent).toBe(true);
  });

  it('lists by item then accessory name, paged, searching both names', async () => {
    const marker = randomUUID();
    const itemB = await makeAsset(`B ${marker}`);
    const itemA = await makeAsset(`A ${marker}`);
    const other = await makeAsset('Other');
    const accessoryC = await makeAsset('C');
    const accessoryD = await makeAsset('D');
    const byAccessory = await makeAsset(`Z ${marker}`);
    const last = await makeRule({ assetId: itemB.id, accessoryId: accessoryC.id });
    const second = await makeRule({ assetId: itemA.id, accessoryId: accessoryD.id });
    const first = await makeRule({ assetId: itemA.id, accessoryId: accessoryC.id });
    const found = await makeRule({ assetId: other.id, accessoryId: byAccessory.id });
    await makeRule();

    const response = await listRules({ search: marker.toUpperCase() });

    expect(response.status).toBe(HTTP_OK);
    expect(response.body.data.map((rule) => rule.id)).toEqual([first.id, second.id, last.id, found.id]);
    expect(response.body.meta.total).toBe(response.body.data.length);
    expect(response.body.data[0].asset.name).toBe(itemA.name);
    const page = await listRules({ search: marker, limit: 1, page: SECOND_PAGE });
    expect(page.body.data.map((rule) => rule.id)).toEqual([second.id]);
  });

  it('keeps the fields a PUT leaves out', async () => {
    const rule = await makeRule({ oncePerEvent: true });

    const response = await changeRule(rule.id, { quantity: RAISED_QUANTITY });

    expect(response.status).toBe(HTTP_OK);
    expect(response.body).toMatchObject({
      assetId: rule.assetId,
      accessoryId: rule.accessoryId,
      quantity: RAISED_QUANTITY,
      oncePerEvent: true,
    });
  });

  // The generic form sends the loaded record back: nested objects still show the old items.
  it('takes the full record from the generic form, changing all four fields', async () => {
    const rule = await makeRule();
    const asset = await makeAsset();
    const accessory = await makeAsset();
    const loaded = (await readRule(rule.id)).body;

    const response = await changeRule(rule.id, {
      ...loaded,
      assetId: asset.id,
      accessoryId: accessory.id,
      quantity: RAISED_QUANTITY,
      oncePerEvent: true,
    });

    expect(response.status).toBe(HTTP_OK);
    expect(await storedRule(rule.id)).toMatchObject({
      assetId: asset.id,
      accessoryId: accessory.id,
      quantity: RAISED_QUANTITY,
      oncePerEvent: true,
    });
    expect(response.body.asset.name).toBe(asset.name);
  });

  it('rejects an item as its own accessory on create', async () => {
    const asset = await makeAsset();

    const response = await addRule({ assetId: asset.id, accessoryId: asset.id, quantity: COUPLERS });

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(response.body.error).toBe('An item cannot be its own accessory');
    expect(await rulesOf(asset.id)).toBe(0);
  });

  it.each([
    ['assetId', 'accessoryId'],
    ['accessoryId', 'assetId'],
  ])('rejects a PUT that changes only %s to match the other side', async (changed, kept) => {
    const rule = await makeRule();

    const response = await changeRule(rule.id, { [changed]: rule[kept] });

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(response.body.error).toBe('An item cannot be its own accessory');
    expect(await storedRule(rule.id)).toEqual(rule);
  });

  it('refuses a second rule for the same pair, on create and on change', async () => {
    const rule = await makeRule();
    const other = await makeRule({ assetId: rule.assetId });

    const again = await addRule({ assetId: rule.assetId, accessoryId: rule.accessoryId, quantity: COUPLERS });
    const changed = await changeRule(other.id, { accessoryId: rule.accessoryId });

    for (const response of [again, changed]) {
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body.error).toBe('This item already has a rule for that accessory');
    }
    expect(await rulesOf(rule.assetId)).toBe([rule, other].length);
    expect(await storedRule(other.id)).toEqual(other);
  });

  it.each(['assetId', 'accessoryId'])('rejects an unknown %s', async (field) => {
    const body = await newRuleBody();
    const rule = await makeRule();

    const createdResponse = await addRule({ ...body, [field]: UNKNOWN_ID });
    const changedResponse = await changeRule(rule.id, { [field]: UNKNOWN_ID });

    expect(createdResponse.status).toBe(HTTP_BAD_REQUEST);
    expect(changedResponse.status).toBe(HTTP_BAD_REQUEST);
    expect(await storedRule(rule.id)).toEqual(rule);
  });

  it.each(['assetId', 'accessoryId'])('rejects a missing or non-text %s', async (field) => {
    const body = await newRuleBody();

    for (const value of INVALID_IDS) {
      expect((await addRule({ ...body, [field]: value })).status).toBe(HTTP_BAD_REQUEST);
    }
  });

  it.each(INVALID_QUANTITIES)('rejects the quantity %j on create', async (quantity) => {
    const body = await newRuleBody();

    const response = await addRule({ ...body, quantity });

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(await rulesOf(body.assetId)).toBe(0);
  });

  it('rejects a bad quantity on change', async () => {
    const rule = await makeRule();

    const response = await changeRule(rule.id, { quantity: 0 });

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(await storedRule(rule.id)).toEqual(rule);
  });

  it.each(INVALID_BOOLEANS)('rejects oncePerEvent %j', async (oncePerEvent) => {
    const body = await newRuleBody();
    const rule = await makeRule();

    const createdResponse = await addRule({ ...body, oncePerEvent });
    const changedResponse = await changeRule(rule.id, { oncePerEvent });

    expect(createdResponse.status).toBe(HTTP_BAD_REQUEST);
    expect(changedResponse.status).toBe(HTTP_BAD_REQUEST);
    expect(await storedRule(rule.id)).toEqual(rule);
  });

  it('answers 404 for an unknown rule', async () => {
    const responses = [
      await readRule(UNKNOWN_ID),
      await changeRule(UNKNOWN_ID, { quantity: COUPLERS }),
      await request(app).delete(ruleUrl(UNKNOWN_ID)).set(auth),
    ];

    for (const response of responses) expect(response.status).toBe(HTTP_NOT_FOUND);
  });

  it('deletes a rule and leaves both items', async () => {
    const rule = await makeRule();

    const response = await request(app).delete(ruleUrl(rule.id)).set(auth);

    expect(response.status).toBe(HTTP_NO_CONTENT);
    expect(await storedRule(rule.id)).toBeNull();
    expect(await prisma.asset.count({ where: { id: { in: [rule.assetId, rule.accessoryId] } } })).toBe(created.length);
  });

  it('deletes an item together with its rules', async () => {
    const rule = await makeRule();

    const response = await request(app).delete(`/api/assets/${rule.assetId}`).set(auth);

    expect(response.status).toBe(HTTP_NO_CONTENT);
    expect(await storedRule(rule.id)).toBeNull();
  });

  it('refuses to delete an item used as an accessory and keeps the rule', async () => {
    const rule = await makeRule();

    const response = await request(app).delete(`/api/assets/${rule.accessoryId}`).set(auth);

    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(await storedRule(rule.id)).toEqual(rule);
    expect(await prisma.asset.count({ where: { id: rule.accessoryId } })).toBe(1);
  });

  it('has the database itself refuse a zero quantity and an item as its own accessory', async () => {
    const { assetId, accessoryId } = await newRuleBody();

    await expect(prisma.accessoryRule.create({ data: { assetId, accessoryId, quantity: 0 } })).rejects.toThrow(
      'AccessoryRule_quantity_check',
    );
    await expect(
      prisma.accessoryRule.create({ data: { assetId, accessoryId: assetId, quantity: COUPLERS } }),
    ).rejects.toThrow('AccessoryRule_not_itself_check');
  });
});
