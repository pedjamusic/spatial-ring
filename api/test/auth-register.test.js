import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const PASSWORD = 'Register123!';
// One below the minimum a new account's password must have.
const SHORT_PASSWORD = 'Short12';
const INVALID_NAMES = [
  { label: 'missing', value: undefined },
  { label: 'blank', value: '   ' },
  { label: 'a number', value: 1 },
  { label: 'too long', value: 'x'.repeat(256) },
];

// Audit 4.1: registration used to be public, so anyone could create an account with full access.
describe('POST /auth/register', () => {
  let auth;
  let ownedEmails;

  beforeAll(async () => {
    auth = await login();
  });

  beforeEach(() => {
    ownedEmails = [];
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { in: ownedEmails } } });
  });

  function ownEmail() {
    const email = `register-${randomUUID()}@example.com`;
    // Track before requests so an unexpected successful register is cleaned up too.
    ownedEmails.push(email);
    return email;
  }

  it('refuses a request without a token and creates no user', async () => {
    const email = ownEmail();

    const res = await request(app)
      .post('/auth/register')
      .send({ name: 'Stranger', email, password: PASSWORD });

    expect(res.status).toBe(HTTP_UNAUTHORIZED);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('lets a logged-in user add an account that can then log in', async () => {
    const email = ownEmail();

    const res = await request(app)
      .post('/auth/register')
      .set(auth)
      .send({ name: 'New crew member', email, password: PASSWORD });

    expect(res.status).toBe(HTTP_CREATED);
    expect(res.body).toEqual({ id: expect.any(String), name: 'New crew member', email });

    const loginRes = await request(app).post('/auth/login').send({ email, password: PASSWORD });
    expect(loginRes.body.user.email).toBe(email);
  });

  // Each case is a separate /auth request, and the /auth rate limit allows 10 per window.
  it.each(INVALID_NAMES)('rejects a name that is $label', async ({ value }) => {
    const email = ownEmail();

    const res = await request(app)
      .post('/auth/register')
      .set(auth)
      .send({ name: value, email, password: PASSWORD });

    expect(res.status).toBe(HTTP_BAD_REQUEST);
    expect(res.body.error).toBe('Invalid name');
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('rejects a password shorter than the minimum', async () => {
    const email = ownEmail();

    const res = await request(app)
      .post('/auth/register')
      .set(auth)
      .send({ name: 'Short password', email, password: SHORT_PASSWORD });

    expect(res.status).toBe(HTTP_BAD_REQUEST);
    expect(res.body.error).toMatch(/at least 8 characters/);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
});
