import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOrigin, newPasswordSchema, resetLink, sendResetEmail, sendVerificationEmail } from '../src/server/auth-providers.ts';

test('passwords respect bcrypt UTF-8 byte limit', () => {
  assert.equal(newPasswordSchema.safeParse('x'.repeat(72)).success, true);
  assert.equal(newPasswordSchema.safeParse('x'.repeat(73)).success, false);
  assert.equal(newPasswordSchema.safeParse('é'.repeat(37)).success, false);
});

test('canonical origin is validated and reset token remains in fragment', () => {
  assert.equal(appOrigin('https://example.com'), 'https://example.com');
  assert.equal(appOrigin('http://example.com'), null);
  assert.equal(appOrigin('https://evil@example.com'), null);
  assert.equal(appOrigin('https://example.com/path'), null);
  assert.equal(appOrigin(undefined), null);
  const url = new URL(resetLink('https://example.com', 'a'.repeat(64)));
  assert.equal(url.search, '');
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('reset_token'), 'a'.repeat(64));
});

test('Resend request includes fragment link and fails closed on provider errors', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => { assert.equal(url, 'https://api.resend.com/emails'); assert.equal(options.headers.Authorization, 'Bearer api-key'); assert.ok(options.signal instanceof AbortSignal); const body = JSON.parse(options.body); assert.deepEqual(body.to, ['user@example.com']); assert.match(body.text, /#reset_token=/); return new Response('{}', {status:200}); };
    await sendResetEmail('api-key','test@example.com','user@example.com',resetLink('https://example.com','a'.repeat(64)));
    globalThis.fetch = async () => new Response('{}', {status:503});
    await assert.rejects(sendResetEmail('api-key','test@example.com','user@example.com','https://example.com/reset#reset_token=x'));
  } finally { globalThis.fetch = original; }
});

test('Resend sends a separate email confirmation link', async () => {
  const original = globalThis.fetch;
  try {
    const url = 'https://example.com/api/v1/auth/verify-email?token=example';
    globalThis.fetch = async (endpoint, options) => {
      assert.equal(endpoint, 'https://api.resend.com/emails');
      const body = JSON.parse(options.body);
      assert.equal(body.subject, 'Konfirmasi email FinTrack');
      assert.ok(body.text.includes(url));
      return new Response('{}');
    };
    await sendVerificationEmail('api-key', 'from@example.com', 'user@example.com', url);
  } finally { globalThis.fetch = original; }
});
