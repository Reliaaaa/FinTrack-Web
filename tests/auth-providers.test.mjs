import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOrigin, newPasswordSchema } from '../src/server/auth-providers.ts';

test('passwords respect bcrypt UTF-8 byte limit', () => {
  assert.equal(newPasswordSchema.safeParse('x'.repeat(72)).success, true);
  assert.equal(newPasswordSchema.safeParse('x'.repeat(73)).success, false);
  assert.equal(newPasswordSchema.safeParse('é'.repeat(37)).success, false);
});

test('canonical origin is validated', () => {
  assert.equal(appOrigin('https://example.com'), 'https://example.com');
  assert.equal(appOrigin('http://example.com'), null);
  assert.equal(appOrigin('https://evil@example.com'), null);
  assert.equal(appOrigin('https://example.com/path'), null);
  assert.equal(appOrigin(undefined), null);
});
