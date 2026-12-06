import { describe, it, expect } from 'vitest';
import { assertTestDatabase } from '../scripts/test-db.mjs';

const PASSWORD = 's3cretpw';
const TEST_URL = `postgresql://u:${PASSWORD}@localhost:5432/app_test`;
const DEV_URL = `postgresql://u:${PASSWORD}@localhost:5432/app`;

describe('assertTestDatabase', () => {
  it('passes for identical URLs whose database ends in _test', () => {
    expect(() => assertTestDatabase(TEST_URL, TEST_URL)).not.toThrow();
  });

  it('throws when the URLs differ', () => {
    expect(() => assertTestDatabase(DEV_URL, TEST_URL)).toThrow();
  });

  it('throws for identical URLs whose database is not a test database', () => {
    expect(() => assertTestDatabase(DEV_URL, DEV_URL)).toThrow(/_test/);
  });

  it('throws when the resolved URL is missing', () => {
    expect(() => assertTestDatabase(undefined, TEST_URL)).toThrow();
  });

  it('never puts the password in the message', () => {
    for (const [a, b] of [[DEV_URL, TEST_URL], [DEV_URL, DEV_URL]]) {
      try {
        assertTestDatabase(a, b);
      } catch (error) {
        expect(error.message).not.toContain(PASSWORD);
        continue;
      }
      throw new Error('expected a throw');
    }
  });
});
