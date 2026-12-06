import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const API_ROOT = path.resolve(import.meta.dirname, '..');
const TEST_ENV_PATH = path.join(API_ROOT, '.env.test');
const TEST_DB_SUFFIX = '_test';

function databaseName(url) {
  return new URL(url).pathname.replace(/^\//, '');
}

// Pure guard: `migrate reset` drops everything, so it must only ever run against the
// database named in api/.env.test. Messages name databases only; URLs carry credentials.
export function assertTestDatabase(resolvedUrl, testEnvUrl) {
  if (!resolvedUrl) {
    throw new Error('Refusing to reset: DATABASE_URL is not set.');
  }
  if (!testEnvUrl) {
    throw new Error('Refusing to reset: api/.env.test does not define DATABASE_URL.');
  }
  if (resolvedUrl !== testEnvUrl) {
    throw new Error(
      `Refusing to reset: DATABASE_URL (database "${databaseName(resolvedUrl)}") differs from api/.env.test (database "${databaseName(testEnvUrl)}").`,
    );
  }
  const name = databaseName(resolvedUrl);
  if (!name.endsWith(TEST_DB_SUFFIX)) {
    throw new Error(`Refusing to reset: database "${name}" does not end in "${TEST_DB_SUFFIX}".`);
  }
}

export function resetTestDatabase() {
  const parsed = dotenv.parse(fs.readFileSync(TEST_ENV_PATH, 'utf8'));
  assertTestDatabase(process.env.DATABASE_URL, parsed.DATABASE_URL);

  try {
    execSync('npx prisma migrate reset --force', {
      cwd: API_ROOT,
      env: process.env,
      stdio: 'pipe',
    });
  } catch (error) {
    throw new Error(`prisma migrate reset failed:\n${error.stderr?.toString() ?? error.message}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  resetTestDatabase();
  console.log('[TEST DB] Reset from prisma/migrations');
}
