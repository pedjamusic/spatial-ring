import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const PASSWORD = 'EmailCase123!';
const TEST_BCRYPT_COST = 4;

// Separate from auth-register.test.js: each file gets its own /auth rate limit of 10 requests.
describe('Email letter case on register and login', () => {
  let auth;
  const ownedEmails = [];

  beforeAll(async () => {
    auth = await login();
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { in: ownedEmails } } });
  });

  it('stores a new email trimmed and lowercased, and treats other casings as the same account', async () => {
    const id = randomUUID();
    const typed = `  Ana-${id}@Example.COM `;
    const stored = `ana-${id}@example.com`;
    // The typed form too, so a regression that stores it as typed is still cleaned up.
    ownedEmails.push(stored, typed);

    const res = await request(app)
      .post('/auth/register')
      .set(auth)
      .send({ name: 'Ana', email: typed, password: PASSWORD });
    expect(res.status).toBe(HTTP_CREATED);
    expect(res.body.email).toBe(stored);

    const duplicate = await request(app)
      .post('/auth/register')
      .set(auth)
      .send({ name: 'Ana again', email: stored, password: PASSWORD });
    expect(duplicate.status).toBe(HTTP_BAD_REQUEST);

    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: `ANA-${id}@example.com`, password: PASSWORD });
    expect(loginRes.status).toBe(HTTP_OK);
  });

  it('still logs in an account stored with capitals before emails were lowercased', async () => {
    const id = randomUUID();
    const legacy = `Legacy-${id}@Example.com`;
    ownedEmails.push(legacy);
    await prisma.user.create({
      data: { name: 'Legacy', email: legacy, passwordHash: await bcrypt.hash(PASSWORD, TEST_BCRYPT_COST) },
    });

    const res = await request(app)
      .post('/auth/login')
      .send({ email: legacy.toLowerCase(), password: PASSWORD });
    expect(res.status).toBe(HTTP_OK);
  });
});
