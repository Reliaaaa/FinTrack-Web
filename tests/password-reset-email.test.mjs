import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passwordResetConfig, passwordResetLink, sendPasswordResetEmail } from '../src/server/password-reset-email.ts';

const origin = 'https://beta.example.com';
const env = { APP_URL: origin, BREVO_API_KEY: 'fake-key', BREVO_FROM_EMAIL: ' sender@example.com ' };
const token = 'a'.repeat(64);

test('password reset requires both Brevo settings and a canonical origin', () => {
  assert.deepEqual(passwordResetConfig(env), { origin, apiKey: 'fake-key', from: 'sender@example.com' });
  assert.equal(passwordResetConfig({ ...env, BREVO_API_KEY: '' }), null);
  assert.equal(passwordResetConfig({ ...env, BREVO_FROM_EMAIL: 'not-an-email' }), null);
  assert.equal(passwordResetConfig({ ...env, APP_URL: origin + '/wrong' }), null);
});

test('reset links keep the token in the browser fragment', () => {
  const link = new URL(passwordResetLink(origin, token));
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, '/reset-password');
  assert.equal(link.search, '');
  assert.equal(link.hash, '#token=' + token);
});

test('Brevo request uses verified sender and a plain text reset link', async () => {
  const mock = async (url, init) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(init.headers['api-key'], 'fake-key');
    assert.equal(init.redirect, 'error');
    const body = JSON.parse(init.body);
    assert.deepEqual(body.sender, { name: 'FinTrack', email: 'sender@example.com' });
    assert.deepEqual(body.to, [{ email: 'user@example.com' }]);
    assert.ok(body.textContent.includes(passwordResetLink(origin, token)));
    return new Response(null, { status: 201 });
  };
  await sendPasswordResetEmail(passwordResetConfig(env), 'user@example.com', token, mock);
});

test('Brevo errors report status but do not expose response contents', async () => {
  await assert.rejects(sendPasswordResetEmail(passwordResetConfig(env), 'user@example.com', token,
    async () => new Response('sensitive', { status: 401 })), /^Error: Brevo delivery failed \(401\)$/);
});
