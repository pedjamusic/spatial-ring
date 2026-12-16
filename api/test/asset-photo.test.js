import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { deletePhotoFile } from '../src/middleware/upload.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
// The folder app.js serves at /uploads/assets.
const UPLOADS_DIR = new URL('../uploads/assets/', import.meta.url);
// A complete 1x1 PNG, so the served bytes are a real image.
const PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b4944415478da636000020000050001e9fadcd80000000049454e44ae426082',
  'hex',
);
const HTML_BYTES = Buffer.from('<script>alert(localStorage.token)</script>');

// Audit 4.3: the client's filename and Content-Type must not decide what the server stores and serves.
describe('Asset photo upload', () => {
  let auth;
  const ownedAssetIds = [];

  beforeAll(async () => {
    auth = await login();
  });

  afterEach(async () => {
    // Movements reference the asset, so they go before the assets.
    await prisma.movement.deleteMany({ where: { assetId: { in: ownedAssetIds } } });
    const assets = await prisma.asset.findMany({ where: { id: { in: ownedAssetIds } } });
    assets.forEach((asset) => deletePhotoFile(asset.photoUrl));
    await prisma.asset.deleteMany({ where: { id: { in: ownedAssetIds } } });
    ownedAssetIds.length = 0;
  });

  async function createAsset() {
    const res = await request(app).post('/api/assets').set(auth).send({ name: 'Photo upload test' });
    expect(res.status).toBe(HTTP_CREATED);
    ownedAssetIds.push(res.body.id);
    return res.body.id;
  }

  async function uploadPhoto(id) {
    const res = await request(app)
      .post(`/api/assets/${id}/photo`)
      .set(auth)
      .attach('photo', PNG_BYTES, { filename: 'x.png', contentType: 'image/png' });
    expect(res.status).toBe(HTTP_OK);
    return res.body.filename;
  }

  it('rejects an HTML file that claims to be a PNG', async () => {
    const id = await createAsset();
    const res = await request(app)
      .post(`/api/assets/${id}/photo`)
      .set(auth)
      .attach('photo', HTML_BYTES, { filename: 'x.html', contentType: 'image/png' });

    expect(res.status).toBe(HTTP_BAD_REQUEST);
    const asset = await prisma.asset.findUnique({ where: { id } });
    expect(asset.photoUrl).toBeNull();
  });

  it('stores a real PNG under a .png name and serves it as an image, whatever the client named it', async () => {
    const id = await createAsset();
    const res = await request(app)
      .post(`/api/assets/${id}/photo`)
      .set(auth)
      .attach('photo', PNG_BYTES, { filename: 'x.html', contentType: 'image/png' });

    expect(res.status).toBe(HTTP_OK);
    expect(res.body.filename).toMatch(/\.png$/);

    const served = await request(app).get(`/uploads/assets/${res.body.filename}`);
    expect(served.status).toBe(HTTP_OK);
    expect(served.headers['content-type']).toBe('image/png');
  });

  it('keeps the photo when the database refuses to delete the asset', async () => {
    const id = await createAsset();
    const filename = await uploadPhoto(id);
    const user = await prisma.user.findUnique({ where: { email: 'tester@example.com' } });
    await prisma.movement.create({ data: { assetId: id, type: 'Stored', quantity: 1, performedById: user.id } });

    const res = await request(app).delete(`/api/assets/${id}`).set(auth);

    expect(res.status).toBe(HTTP_BAD_REQUEST);
    const asset = await prisma.asset.findUnique({ where: { id } });
    expect(asset.photoUrl).toBe(filename);
    const served = await request(app).get(`/uploads/assets/${filename}`);
    expect(served.status).toBe(HTTP_OK);
  });

  it('removes the photo file when the asset is deleted', async () => {
    const id = await createAsset();
    const filename = await uploadPhoto(id);

    const res = await request(app).delete(`/api/assets/${id}`).set(auth);

    expect(res.status).toBe(HTTP_NO_CONTENT);
    await expect(fs.access(new URL(filename, UPLOADS_DIR))).rejects.toThrow();
  });

  // Files saved before upload sniffing keep whatever extension the client chose.
  it.each(['html', 'js', 'svg'])('does not serve a .%s file already in the uploads folder', async (ext) => {
    const filename = `planted-${randomUUID()}.${ext}`;
    await fs.writeFile(new URL(filename, UPLOADS_DIR), HTML_BYTES);
    try {
      const served = await request(app).get(`/uploads/assets/${filename}`);
      expect(served.status).toBe(HTTP_NOT_FOUND);
    } finally {
      await fs.unlink(new URL(filename, UPLOADS_DIR));
    }
  });
});
