import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const RAW_NOTES = '  First line: "Fragile"\nSecond line: Joe\'s equipment  ';
const INVALID_NOTES = [
  { label: 'number', value: 1 },
  { label: 'boolean', value: false },
  { label: 'object', value: { text: 'Invalid notes' } },
  { label: 'array', value: ['Invalid notes'] },
];

describe('Asset category notes', () => {
  let auth;
  let ownedNames;

  beforeAll(async () => {
    auth = await login();
  });

  beforeEach(() => {
    ownedNames = [];
  });

  afterEach(async () => {
    // Resolve ids from this test's unique names, then delete strictly by id.
    const rows = await prisma.assetCategory.findMany({
      where: { name: { in: ownedNames } },
      select: { id: true },
    });
    await prisma.assetCategory.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
  });

  function ownCategoryName() {
    const name = `Category notes test ${randomUUID()}`;
    // Track before requests so unexpected successful writes are cleaned up too.
    ownedNames.push(name);
    return name;
  }

  async function createFixture() {
    return prisma.assetCategory.create({
      data: { name: ownCategoryName(), notes: RAW_NOTES },
    });
  }

  async function readCategory(id) {
    const response = await request(app).get(`/api/assetCategories/${id}`).set(auth);
    expect(response.status).toBe(HTTP_OK);
    return response.body;
  }

  it('creates notes and returns the exact text on a subsequent GET', async () => {
    const response = await request(app)
      .post('/api/assetCategories')
      .set(auth)
      .send({ name: ownCategoryName(), notes: RAW_NOTES });

    expect(response.status).toBe(HTTP_CREATED);
    expect(response.body.notes).toBe(RAW_NOTES);
    expect((await readCategory(response.body.id)).notes).toBe(RAW_NOTES);
  });

  it('updates notes and returns the exact text on a subsequent GET', async () => {
    const category = await createFixture();
    const notes = '  Updated "instructions"\nKeep Joe\'s boxes dry  ';
    const response = await request(app)
      .put(`/api/assetCategories/${category.id}`)
      .set(auth)
      .send({ name: category.name, notes });

    expect(response.status).toBe(HTTP_OK);
    expect(response.body.notes).toBe(notes);
    expect((await readCategory(category.id)).notes).toBe(notes);
  });

  it('preserves existing notes when PUT omits notes', async () => {
    const category = await createFixture();
    const renamed = ownCategoryName();
    const response = await request(app)
      .put(`/api/assetCategories/${category.id}`)
      .set(auth)
      .send({ name: renamed });

    expect(response.status).toBe(HTTP_OK);
    expect(response.body.notes).toBe(RAW_NOTES);
    expect(await readCategory(category.id)).toMatchObject({
      notes: RAW_NOTES,
      name: renamed,
    });
  });

  it('stores null when creation omits notes', async () => {
    const response = await request(app)
      .post('/api/assetCategories')
      .set(auth)
      .send({ name: ownCategoryName() });

    expect(response.status).toBe(HTTP_CREATED);
    expect(response.body.notes).toBeNull();
    expect((await readCategory(response.body.id)).notes).toBeNull();
  });

  for (const { label, value } of [
    { label: 'empty string', value: '' },
    { label: 'null', value: null },
  ]) {
    it(`accepts ${label} notes on creation`, async () => {
      const response = await request(app)
        .post('/api/assetCategories')
        .set(auth)
        .send({ name: ownCategoryName(), notes: value });

      expect(response.status).toBe(HTTP_CREATED);
      expect(response.body.notes).toBe(value);
      expect((await readCategory(response.body.id)).notes).toBe(value);
    });

    it(`clears existing notes with ${label} on update`, async () => {
      const category = await createFixture();
      const response = await request(app)
        .put(`/api/assetCategories/${category.id}`)
        .set(auth)
        .send({ name: category.name, notes: value });

      expect(response.status).toBe(HTTP_OK);
      expect(response.body.notes).toBe(value);
      expect((await readCategory(category.id)).notes).toBe(value);
    });
  }

  for (const { label, value } of INVALID_NOTES) {
    it(`rejects ${label} notes on POST without creating a category`, async () => {
      const name = ownCategoryName();
      const response = await request(app)
        .post('/api/assetCategories')
        .set(auth)
        .send({ name, notes: value });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await prisma.assetCategory.findUnique({ where: { name } })).toBeNull();
    });

    it(`rejects ${label} notes on PUT and leaves the category unchanged`, async () => {
      const category = await createFixture();
      const response = await request(app)
        .put(`/api/assetCategories/${category.id}`)
        .set(auth)
        .send({ name: ownCategoryName(), notes: value });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(await readCategory(category.id)).toMatchObject({
        name: category.name,
        notes: RAW_NOTES,
      });
    });
  }
});
