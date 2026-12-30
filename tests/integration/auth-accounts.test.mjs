import assert from 'node:assert/strict';
import { createHash, createSign, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { hash } from 'bcryptjs';
import { db, ensureSchema } from '../../src/server/db.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const adminURL = process.env.FINTRACK_TEST_ADMIN_URL;
const password = 'ValidPassword123!';
const profiles = {
  matched: { sub: 'google-matched', email: 'linked@example.test', email_verified: true, name: 'Linked Google' },
  legacyMatched: { sub: 'google-legacy-matched', email: 'legacy@example.test', email_verified: true, name: 'Legacy Google' },
  wrong: { sub: 'google-wrong', email: 'other@example.test', email_verified: true, name: 'Other' },
  unverified: { sub: 'google-unverified', email: 'linked@example.test', email_verified: false, name: 'Unverified' },
  conflict: { sub: 'google-owned-by-b', email: 'linked@example.test', email_verified: true, name: 'Conflict' },
  isolated: { sub: 'google-isolated', email: 'isolated@example.test', email_verified: true, name: 'Isolated Google' },
};
const nativeKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const nativeJwk = { ...nativeKeys.publicKey.export({ format: 'jwk' }), kid: 'fintrack-native-test-key', alg: 'RS256', use: 'sig' };

function nativeIdToken({ sub, email, nonce, email_verified = true, exp = Math.floor(Date.now() / 1000) + 3600, aud = 'test-client', iss = 'https://accounts.google.com' }) {
  const now = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: nativeJwk.kid })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({ iss, aud, sub, email, email_verified, name: 'Native Fixture', nonce, iat: now, exp })).toString('base64url');
  const unsigned = `${head}.${claims}`;
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(nativeKeys.privateKey).toString('base64url')}`;
}

function adminConnection(value) {
  assert.ok(value, 'Set FINTRACK_TEST_ADMIN_URL to a local PostgreSQL admin URL');
  const url = new URL(value);
  assert.equal(url.protocol, 'postgresql:');
  assert.ok(['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname), 'Auth integration tests only create databases on localhost');
  assert.ok(['/postgres', '/fintrack'].includes(url.pathname));
  return url;
}

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  return port;
}

function cookieHeader(response, prior = '') {
  const jar = new Map(prior.split(';').map(part => part.trim()).filter(Boolean).map(item => item.split('=', 2)));
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(';');
    const [name, value] = pair.split('=', 2);
    if (attributes.some(attribute => /^\s*Max-Age=0\s*$/i.test(attribute))) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function request(base, path, { method = 'GET', cookie, body, origin = base, redirect = 'manual' } = {}) {
  const response = await fetch(`${base}${path}`, {
    method, redirect,
    headers: { origin, 'x-forwarded-proto': 'http', ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let json = null;
  if ((response.headers.get('content-type') || '').includes('json') && text) {
    try { json = JSON.parse(text); } catch { /* Preserve provider error text for assertions. */ }
  }
  return { response, json, text, cookie: cookieHeader(response, cookie) };
}

async function seedUser(client, email, { name = 'Fixture User', googleSubject, passwordEnabled = true, emailVerified = true } = {}) {
  const id = randomUUID();
  const now = new Date();
  await client.query('INSERT INTO users(id,name,email,password_hash,email_verified,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6)', [id, name, email, passwordEnabled ? await hash(password, 4) : null, emailVerified, now]);
  if (passwordEnabled) await client.query('INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES($1,$2,\'credential\',$3,$4,$5,$5)', [randomUUID(), id, id, await hash(password, 4), now]);
  if (googleSubject) await client.query('INSERT INTO auth_accounts(id,account_id,provider_id,user_id,created_at,updated_at) VALUES($1,$2,\'google\',$3,$4,$4)', [randomUUID(), googleSubject, id, now]);
  const data = { name, wallets: [{ id: `wallet-${id}`, name: 'Cash', type: 'cash', openingBalance: 1234, color: '#123456' }], entries: [{ id: `entry-${id}`, title: 'Private fixture', amount: 321, type: 'expense', walletId: `wallet-${id}`, category: 'Test', date: '2026-06-01' }] };
  await client.query('INSERT INTO finance_data(user_id,data) VALUES($1,$2)', [id, data]);
  return { id, data };
}

async function waitForServer(base, child, logs) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Next exited early: ${logs()}`);
    try {
      const response = await fetch(`${base}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok && (await response.json()).database === 'connected') return;
    } catch { /* Wait for the test app to start. */ }
    await new Promise(resolveWait => setTimeout(resolveWait, 250));
  }
  throw new Error(`Next did not become ready: ${logs()}`);
}

async function googleCallback(base, code, { cookie, link = false, password: suppliedPassword = password, fixtureFile } = {}) {
  let start;
  if (link) start = await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie, body: { password: suppliedPassword } });
  else start = await request(base, '/api/v1/auth/google');
  const authorizationURL = start.json?.url || start.response.headers.get('location');
  if ((!start.json?.url && (start.response.status < 300 || start.response.status >= 400)) || !authorizationURL?.startsWith('https://accounts.google.com/')) return start;
  const googleURL = new URL(authorizationURL);
  const nonce = googleURL.searchParams.get('nonce');
  await writeFile(fixtureFile, JSON.stringify({ [code]: { profile: profiles[code], nonce } }));
  const callback = new URL(googleURL.searchParams.get('redirect_uri'));
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', googleURL.searchParams.get('state'));
  return request(base, callback.pathname + callback.search, { cookie: start.cookie });
}

async function browserGoogleCallback(base, code, input, { cookie, fixtureFile } = {}) {
  const start = await request(base, '/api/v1/auth/native/browser/start', { method: 'POST', cookie, body: input });
  assert.equal(start.response.status, 200, JSON.stringify(start.json));
  const googleURL = new URL(start.json.url);
  const fixtureRecords = JSON.parse(await readFile(fixtureFile, 'utf8'));
  fixtureRecords[code] = { profile: profiles[code], nonce: googleURL.searchParams.get('nonce') };
  await writeFile(fixtureFile, JSON.stringify(fixtureRecords));
  const callback = new URL(googleURL.searchParams.get('redirect_uri'));
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', googleURL.searchParams.get('state'));
  const returned = await request(base, callback.pathname + callback.search, { cookie: start.cookie });
  const location = returned.response.headers.get('location');
  assert.ok(location, `Google callback status=${returned.response.status}`);
  const approvalURL = new URL(location, base);
  assert.equal(approvalURL.pathname, '/native/approve');
  const approval = await request(base, approvalURL.pathname + approvalURL.search, { cookie: returned.cookie });
  return { start, returned, approvalURL, approval, cookie: returned.cookie };
}

test('Better Auth Google linking keeps identities and finance data isolated', { timeout: 180_000 }, async t => {
  const admin = new pg.Client({ connectionString: adminConnection(adminURL).toString(), ssl: false });
  const dbName = `fintrack_auth_${randomBytes(6).toString('hex')}`;
  const dbURL = new URL(adminURL);
  dbURL.pathname = `/${dbName}`;
  const previousDatabaseURL = process.env.DATABASE_URL;
  let child;
  let created = false;
  let logs = '';
  let fixtureDir;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${dbName}"`);
    created = true;
    process.env.DATABASE_URL = dbURL.toString();
    await ensureSchema();
    const fixtures = new pg.Client({ connectionString: dbURL.toString(), ssl: false });
    await fixtures.connect();
    try {
      const a = await seedUser(fixtures, 'linked@example.test', { name: 'Password Owner' });
      const legacy = await seedUser(fixtures, 'legacy@example.test', { name: 'Legacy Owner', emailVerified: false });
      const b = await seedUser(fixtures, 'conflict@example.test', { name: 'Other Owner', googleSubject: 'google-owned-by-b' });
      const solo = await seedUser(fixtures, 'isolated@example.test', { name: 'Isolated Owner', googleSubject: 'google-isolated', passwordEnabled: false });
      const port = await freePort();
      const base = `http://127.0.0.1:${port}`;
      const preload = resolve(root, 'tests/integration/mock-google-fetch.mjs');
      fixtureDir = await mkdtemp(resolve(tmpdir(), 'fintrack-google-fixture-'));
      const fixtureFile = resolve(fixtureDir, 'profiles.json');
      await writeFile(fixtureFile, JSON.stringify({ nativeJwks: [nativeJwk] }));
      child = spawn(process.execPath, [requireNext(), 'dev', '-p', String(port), '-H', '127.0.0.1'], {
        cwd: root,
        env: {
          ...process.env,
          DATABASE_URL: dbURL.toString(), APP_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
          GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret',
          FINTRACK_TEST_GOOGLE_FIXTURE_FILE: fixtureFile,
          NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import=${preload}`.trim(),
          NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data.toString()).slice(-5000); });
      await waitForServer(base, child, () => logs);

      await t.test('native Google nonce is server-issued, intent-bound, short-lived, and one-use', async () => {
        const issued = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        assert.equal(issued.response.status, 200, JSON.stringify(issued.json));
        assert.equal(issued.json.serverClientId, 'test-client');
        assert.equal(typeof issued.json.nonce, 'string');
        assert.ok(Date.parse(issued.json.expiresAt) > Date.now());
        const rejected = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: 'not-a-jwt', nonce: issued.json.nonce } });
        assert.equal(rejected.response.status, 401);
        const replay = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: 'not-a-jwt', nonce: issued.json.nonce } });
        assert.equal(replay.response.status, 401);
        assert.equal(replay.json.error, 'invalid_nonce');
        const linkNonceWithoutSession = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'link' } });
        assert.equal(linkNonceWithoutSession.response.status, 401);
        await fixtures.query("INSERT INTO auth_verifications(id,identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,$3,NOW()-INTERVAL '1 second',NOW(),NOW())", [randomUUID(), 'native-google:sign-in:anonymous:expired-fixture', 'expired-fixture-hash']);
        const cleanTrigger = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        assert.equal(cleanTrigger.response.status, 200);
        assert.equal((await fixtures.query('SELECT COUNT(*)::int AS count FROM auth_verifications WHERE identifier=$1', ['native-google:sign-in:anonymous:expired-fixture'])).rows[0].count, 0);
      });

      await t.test('native Google link nonce is bound to the authenticated user and password check', async () => {
        const login = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(login.response.status, 200);
        const issued = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', cookie: login.cookie, body: { intent: 'link' } });
        assert.equal(issued.response.status, 200);
        const wrongIntent = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: 'not-a-jwt', nonce: issued.json.nonce } });
        assert.equal(wrongIntent.json.error, 'invalid_nonce');
        const passwordNonce = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', cookie: login.cookie, body: { intent: 'link' } });
        const denied = await request(base, '/api/v1/auth/native/google/link', { method: 'POST', cookie: login.cookie, body: { idToken: 'not-a-jwt', nonce: passwordNonce.json.nonce, password: 'WrongPassword123!' } });
        assert.equal(denied.response.status, 403);
        assert.equal(denied.json.error, 'invalid_password');
        const replay = await request(base, '/api/v1/auth/native/google/link', { method: 'POST', cookie: login.cookie, body: { idToken: 'not-a-jwt', nonce: passwordNonce.json.nonce, password } });
        assert.equal(replay.response.status, 401);
        assert.equal(replay.json.error, 'invalid_nonce');
      });

      await t.test('native Google sign-in verifies ID token claims and leaves existing Web tokens untouched', async () => {
        await fixtures.query("UPDATE auth_accounts SET access_token='web-access-retained', id_token='web-id-retained' WHERE provider_id='google' AND account_id='google-isolated'");
        // Two concurrent anonymous clients must keep separate, independently usable challenges.
        const [issuedA, issuedB] = await Promise.all([
          request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } }),
          request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } }),
        ]);
        assert.notEqual(issuedA.json.nonce, issuedB.json.nonce);
        const idTokenA = nativeIdToken({ sub: 'google-isolated', email: 'isolated@example.test', nonce: issuedA.json.nonce });
        const idTokenB = nativeIdToken({ sub: 'google-isolated', email: 'isolated@example.test', nonce: issuedB.json.nonce });
        const signedInA = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: idTokenA, nonce: issuedA.json.nonce } });
        assert.equal(signedInA.response.status, 200);
        const signedIn = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: idTokenB, nonce: issuedB.json.nonce } });
        assert.equal(signedIn.response.status, 200, JSON.stringify(signedIn.json));
        assert.equal(signedIn.json.user.id, solo.id);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: signedIn.cookie })).json.user.id, solo.id);
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: signedIn.cookie })).json.data, solo.data);
        const stored = await fixtures.query("SELECT access_token,id_token,refresh_token FROM auth_accounts WHERE provider_id='google' AND account_id='google-isolated'");
        assert.equal(stored.rows[0].access_token, 'web-access-retained');
        assert.equal(stored.rows[0].id_token, 'web-id-retained');
        assert.equal(stored.rows[0].refresh_token, null);
        const badSignatureNonce = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        const validSignatureToken = nativeIdToken({ sub: 'google-isolated', email: 'isolated@example.test', nonce: badSignatureNonce.json.nonce });
        const [tokenHeader, tokenClaims, tokenSignature] = validSignatureToken.split('.');
        const signatureIndex = Math.floor(tokenSignature.length / 2);
        const tamperedSignature = `${tokenSignature.slice(0, signatureIndex)}${tokenSignature[signatureIndex] === 'a' ? 'b' : 'a'}${tokenSignature.slice(signatureIndex + 1)}`;
        const badSignature = `${tokenHeader}.${tokenClaims}.${tamperedSignature}`;
        assert.equal((await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: badSignature, nonce: badSignatureNonce.json.nonce } })).response.status, 401);
        await fixtures.query("UPDATE auth_sessions SET expires_at=NOW()-INTERVAL '1 second' WHERE user_id=$1", [solo.id]);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: signedIn.cookie })).response.status, 401);
        const freshNonce = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        const freshToken = nativeIdToken({ sub: 'google-isolated', email: 'isolated@example.test', nonce: freshNonce.json.nonce });
        const freshLogin = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: freshToken, nonce: freshNonce.json.nonce } });
        assert.equal(freshLogin.response.status, 200);
        assert.equal((await request(base, '/api/v1/auth/logout', { method: 'POST', cookie: freshLogin.cookie })).response.status, 200);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: freshLogin.cookie })).response.status, 401);
        for (const invalid of [
          { aud: 'another-client' },
          { exp: Math.floor(Date.now() / 1000) - 120 },
          { iss: 'https://attacker.example' },
          { email_verified: false },
          { nonce: 'wrong-nonce' },
        ]) {
          const challenge = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
          const token = nativeIdToken({ sub: 'google-isolated', email: 'isolated@example.test', nonce: challenge.json.nonce, ...invalid });
          const rejected = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: token, nonce: challenge.json.nonce } });
          assert.equal(rejected.response.status, 401, `expected invalid ${Object.keys(invalid)[0]} to be rejected`);
        }
        const existingPasswordNonce = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        const passwordOnlyEmailToken = nativeIdToken({ sub: 'google-not-linked', email: 'linked@example.test', nonce: existingPasswordNonce.json.nonce });
        const existingPasswordAccount = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken: passwordOnlyEmailToken, nonce: existingPasswordNonce.json.nonce } });
        assert.equal(existingPasswordAccount.response.status, 409);
        assert.equal(existingPasswordAccount.json.error, 'account_requires_password_login');
      });

      await t.test('native Google signup creates a normal Better Auth session without storing Google tokens', async () => {
        const issued = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', body: { intent: 'sign-in' } });
        const idToken = nativeIdToken({ sub: 'google-native-new', email: 'native-new@example.test', nonce: issued.json.nonce });
        const signedIn = await request(base, '/api/v1/auth/native/google/sign-in', { method: 'POST', body: { idToken, nonce: issued.json.nonce } });
        assert.equal(signedIn.response.status, 200, JSON.stringify(signedIn.json));
        const account = await fixtures.query("SELECT access_token,id_token,refresh_token FROM auth_accounts WHERE provider_id='google' AND account_id='google-native-new'");
        assert.equal(account.rowCount, 1);
        assert.equal(account.rows[0].access_token, null);
        assert.equal(account.rows[0].id_token, null);
        assert.equal(account.rows[0].refresh_token, null);
        assert.equal((await request(base, '/api/v1/bootstrap', { cookie: signedIn.cookie })).json.user.id, signedIn.json.user.id);
      });

      await t.test('authenticated and CSRF checks reject unauthenticated account actions', async () => {
        assert.equal((await request(base, '/api/v1/auth/accounts')).response.status, 401);
        assert.equal((await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', body: { password } })).response.status, 401);
        const login = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(login.response.status, 200, JSON.stringify(login.json));
        assert.equal((await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: login.cookie, origin: 'http://evil.example', body: { password } })).response.status, 403);
      });

      await t.test('legacy unverified local password account can log in and begin explicit matching Google link', async () => {
        const login = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'legacy@example.test', password } });
        assert.equal(login.response.status, 200, `legacy password login status=${login.response.status} error=${login.json?.error}`);
        const wrongPassword = await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: login.cookie, body: { password: 'WrongPassword123!' } });
        assert.equal(wrongPassword.response.status, 403, `wrong-password rejection status=${wrongPassword.response.status} code=${wrongPassword.json?.error}`);
        assert.equal(wrongPassword.json.error, 'invalid_password');
        assert.equal(wrongPassword.json.url, undefined, 'wrong password must not create an OAuth initiation');
        assert.equal(wrongPassword.response.headers.getSetCookie().length, 0, 'wrong password must not set OAuth state cookies');
        const start = await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: login.cookie, body: { password } });
        // Baseline captures whether a valid session/password reaches Google; no OAuth values are printed.
        const authorizationURL = start.json?.url || start.response.headers.get('location');
        const targetOrigin = (() => { try { return new URL(authorizationURL).origin; } catch { return null; } })();
        assert.ok(start.json?.url || (start.response.status >= 300 && start.response.status < 400), `legacy explicit link status=${start.response.status} error=${start.json?.error}`);
        assert.equal(targetOrigin, 'https://accounts.google.com');
        const authParams = new URL(authorizationURL).searchParams;
        assert.equal(authParams.get('code_challenge_method'), 'S256');
        assert.ok(authParams.get('code_challenge'), 'PKCE challenge is required');
        await writeFile(fixtureFile, JSON.stringify({ legacyMatched: { profile: profiles.legacyMatched, nonce: new URL(authorizationURL).searchParams.get('nonce') } }));
        const googleURL = new URL(authorizationURL);
        const callback = new URL(googleURL.searchParams.get('redirect_uri'));
        callback.searchParams.set('code', 'legacyMatched');
        callback.searchParams.set('state', googleURL.searchParams.get('state'));
        const completed = await request(base, callback.pathname + callback.search, { cookie: start.cookie });
        const linked = await fixtures.query("SELECT user_id FROM auth_accounts WHERE provider_id='google' AND account_id='google-legacy-matched'");
        assert.ok(completed.response.status >= 300 && completed.response.status < 400, `legacy callback status=${completed.response.status}`);
        assert.equal(linked.rows[0]?.user_id, legacy.id, 'matching verified Google should link legacy local account to its existing user');
        assert.equal((await fixtures.query('SELECT email_verified FROM users WHERE id=$1', [legacy.id])).rows[0].email_verified, false);
        const googleSession = await request(base, '/api/v1/auth/me', { cookie: completed.cookie });
        assert.equal(googleSession.json.user.id, legacy.id);
        const googleData = await request(base, '/api/v1/bootstrap', { cookie: completed.cookie });
        assert.equal(googleData.json.user.id, legacy.id);
        assert.deepEqual(googleData.json.data, legacy.data);
        const passwordAgain = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'legacy@example.test', password } });
        assert.equal(passwordAgain.response.status, 200);
        const passwordData = await request(base, '/api/v1/bootstrap', { cookie: passwordAgain.cookie });
        assert.equal(passwordData.json.user.id, legacy.id);
        assert.deepEqual(passwordData.json.data, googleData.json.data);
      });

      let loginA = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
      assert.equal(loginA.response.status, 200, JSON.stringify(loginA.json));
      let cookieA = loginA.cookie;
      const beforeLink = await request(base, '/api/v1/bootstrap', { cookie: cookieA });
      assert.deepEqual(beforeLink.json.data, a.data);

      await t.test('Google login before explicit linking cannot create an email duplicate', async () => {
        const attempt = await googleCallback(base, 'matched', { fixtureFile });
        assert.ok([302, 400, 401].includes(attempt.response.status));
        const count = await fixtures.query('SELECT COUNT(*)::int AS count FROM users WHERE email=$1', ['linked@example.test']);
        assert.equal(count.rows[0].count, 1);
      });

      await t.test('a logged-out account-link callback cannot attach Google', async () => {
        const start = await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: cookieA, body: { password } });
        const googleURL = new URL(start.json?.url || start.response.headers.get('location'));
        const callback = new URL(googleURL.searchParams.get('redirect_uri'));
        callback.searchParams.set('code', 'matched');
        callback.searchParams.set('state', googleURL.searchParams.get('state'));
        await writeFile(fixtureFile, JSON.stringify({ matched: { profile: profiles.matched, nonce: googleURL.searchParams.get('nonce') } }));
        const logout = await request(base, '/api/v1/auth/logout', { method: 'POST', cookie: start.cookie });
        assert.equal(logout.response.status, 200);
        const stateOnlyCookie = cookieHeader(logout.response, start.cookie);
        await request(base, callback.pathname + callback.search, { cookie: stateOnlyCookie });
        const account = await fixtures.query("SELECT COUNT(*)::int AS count FROM auth_accounts WHERE provider_id='google' AND user_id=$1", [a.id]);
        assert.equal(account.rows[0].count, 0);
        loginA = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(loginA.response.status, 200);
        cookieA = loginA.cookie;
      });

      await t.test('matching verified Google account explicitly links to the active password user', async () => {
        const linked = await googleCallback(base, 'matched', { cookie: cookieA, link: true, fixtureFile });
        assert.ok(linked.response.status >= 300 && linked.response.status < 400, `callback returned ${linked.response.status} ${linked.response.headers.get('location')}: ${linked.text} ${logs}`);
        const account = await fixtures.query("SELECT user_id FROM auth_accounts WHERE provider_id='google' AND account_id='google-matched'");
        assert.equal(account.rows[0]?.user_id, a.id, `location=${linked.response.headers.get('location')} body=${linked.text} logs=${logs}`);
        const count = await fixtures.query('SELECT COUNT(*)::int AS count FROM users WHERE email=$1', ['linked@example.test']);
        assert.equal(count.rows[0].count, 1);
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: cookieA })).json.data, a.data);
      });

      await t.test('wrong and unverified Google emails do not link', async () => {
        for (const code of ['wrong', 'unverified']) {
          const callback = await googleCallback(base, code, { cookie: cookieA, link: true, fixtureFile });
          const location = callback.response.headers.get('location') || '';
          assert.equal(location.includes('error_description'), false, 'provider error details must not be forwarded to the browser');
          if (code === 'unverified' && location) assert.equal(new URL(location).searchParams.get('reason'), 'google_email_unverified', `safe callback result must map only the reason code; location=${new URL(location).pathname}`);
          const result = await fixtures.query('SELECT COUNT(*)::int AS count FROM auth_accounts WHERE provider_id=\'google\' AND user_id=$1', [a.id]);
          assert.equal(result.rows[0].count, 1);
        }
      });

      await t.test('a Google subject owned by another user cannot be linked', async () => {
        await googleCallback(base, 'conflict', { cookie: cookieA, link: true, fixtureFile });
        const owner = await fixtures.query("SELECT user_id FROM auth_accounts WHERE provider_id='google' AND account_id='google-owned-by-b'");
        assert.equal(owner.rows[0].user_id, b.id);
        assert.equal((await fixtures.query('SELECT COUNT(*)::int AS count FROM users', [])).rows[0].count, 5);
      });

      await t.test('stale sessions cannot unlink a provider', async () => {
        await fixtures.query("UPDATE auth_sessions SET created_at=NOW()-INTERVAL '25 hours' WHERE user_id=$1", [a.id]);
        const stale = await request(base, '/api/v1/auth/accounts/google', { method: 'DELETE', cookie: cookieA, body: { password } });
        assert.equal(stale.response.status, 401, JSON.stringify(stale.json));
        assert.equal(stale.json.error, 'reauth_required');
        const linked = await fixtures.query("SELECT COUNT(*)::int AS count FROM auth_accounts WHERE provider_id='google' AND user_id=$1", [a.id]);
        assert.equal(linked.rows[0].count, 1);
        loginA = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(loginA.response.status, 200);
        cookieA = loginA.cookie;
      });

      await t.test('Google login after linking reuses the same user and data', async () => {
        const googleLogin = await googleCallback(base, 'matched', { fixtureFile });
        assert.ok(googleLogin.response.status >= 300 && googleLogin.response.status < 400, `callback returned ${googleLogin.response.status}: ${logs}`);
        const me = await request(base, '/api/v1/auth/me', { cookie: googleLogin.cookie });
        assert.equal(me.json.user.id, a.id);
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: googleLogin.cookie })).json.data, a.data);
        assert.equal((await request(base, '/api/v1/bootstrap', { cookie: googleLogin.cookie })).json.user.id, (await request(base, '/api/v1/bootstrap', { cookie: cookieA })).json.user.id);
      });

      await t.test('users retain data isolation and unlink cannot remove the final method', async () => {
        const loginB = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'conflict@example.test', password } });
        assert.equal(loginB.response.status, 200);
        assert.notDeepEqual((await request(base, '/api/v1/bootstrap', { cookie: loginB.cookie })).json.data, a.data);
        const loginSolo = await googleCallback(base, 'isolated', { fixtureFile });
        assert.ok(loginSolo.response.status >= 300 && loginSolo.response.status < 400);
        const blocked = await request(base, '/api/v1/auth/accounts/google', { method: 'DELETE', cookie: loginSolo.cookie, body: { password } });
        assert.equal(blocked.response.status, 409, JSON.stringify(blocked.json));
        assert.equal(blocked.json.error, 'last_sign_in_method');
        const stillLinked = await fixtures.query("SELECT COUNT(*)::int AS count FROM auth_accounts WHERE user_id=$1 AND provider_id='google'", [solo.id]);
        assert.equal(stillLinked.rows[0].count, 1);
      });

      await t.test('valid unlink preserves password login and finance data', async () => {
        const linkedLogin = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        const unlinked = await request(base, '/api/v1/auth/accounts/google', { method: 'DELETE', cookie: linkedLogin.cookie, body: { password } });
        assert.equal(unlinked.response.status, 200, JSON.stringify(unlinked.json));
        assert.deepEqual(unlinked.json, { ok: true });
        assert.equal((await fixtures.query("SELECT COUNT(*)::int AS count FROM auth_accounts WHERE user_id=$1 AND provider_id='google'", [a.id])).rows[0].count, 0);
        const passwordLogin = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(passwordLogin.response.status, 200, JSON.stringify(passwordLogin.json));
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: passwordLogin.cookie })).json.data, a.data);
      });

      await t.test('native linking requires password, matches verified email, and stores no token', async () => {
        const nativeLimitKey = createHash('sha256').update(`account-link:${a.id}`).digest('hex');
        await fixtures.query('DELETE FROM auth_attempts WHERE key=$1', [nativeLimitKey]);
        const fixtureRecords = JSON.parse(await readFile(fixtureFile, 'utf8'));
        fixtureRecords.nativeJwks = [nativeJwk];
        await writeFile(fixtureFile, JSON.stringify(fixtureRecords));
        const passwordLogin = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        for (const badProfile of [
          { sub: 'google-native-mismatch', email: 'other@example.test', email_verified: true, error: 'google_email_mismatch' },
          { sub: 'google-owned-by-b', email: 'linked@example.test', email_verified: true, error: 'account_conflict' },
          { sub: 'google-native-unverified', email: 'linked@example.test', email_verified: false, error: 'link_failed' },
        ]) {
          const challenge = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', cookie: passwordLogin.cookie, body: { intent: 'link' } });
          const badToken = nativeIdToken({ sub: badProfile.sub, email: badProfile.email, email_verified: badProfile.email_verified, nonce: challenge.json.nonce });
          const rejected = await request(base, '/api/v1/auth/native/google/link', { method: 'POST', cookie: passwordLogin.cookie, body: { idToken: badToken, nonce: challenge.json.nonce, password } });
          assert.equal(rejected.json.error, badProfile.error, `expected safe ${badProfile.error} mapping`);
        }
        const issued = await request(base, '/api/v1/auth/native/google/nonce', { method: 'POST', cookie: passwordLogin.cookie, body: { intent: 'link' } });
        assert.equal(issued.response.status, 200);
        const idToken = nativeIdToken({ sub: 'google-native-link', email: 'linked@example.test', nonce: issued.json.nonce });
        await fixtures.query('INSERT INTO auth_attempts(key,attempts,window_start) VALUES($1,5,NOW()) ON CONFLICT(key) DO UPDATE SET attempts=5,window_start=NOW()', [nativeLimitKey]);
        const limited = await request(base, '/api/v1/auth/native/google/link', { method: 'POST', cookie: passwordLogin.cookie, body: { idToken, nonce: issued.json.nonce, password } });
        assert.equal(limited.response.status, 429);
        assert.ok(limited.response.headers.get('retry-after'));
        await fixtures.query('DELETE FROM auth_attempts WHERE key=$1', [nativeLimitKey]);
        const linked = await request(base, '/api/v1/auth/native/google/link', { method: 'POST', cookie: passwordLogin.cookie, body: { idToken, nonce: issued.json.nonce, password } });
        assert.equal(linked.response.status, 200, JSON.stringify(linked.json));
        const account = await fixtures.query("SELECT user_id,access_token,id_token,refresh_token FROM auth_accounts WHERE provider_id='google' AND account_id='google-native-link'");
        assert.equal(account.rows[0].user_id, a.id);
        assert.equal(account.rows[0].access_token, null);
        assert.equal(account.rows[0].id_token, null);
        assert.equal(account.rows[0].refresh_token, null);
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: linked.cookie })).json.data, a.data);
        const unlinked = await request(base, '/api/v1/auth/accounts/google', { method: 'DELETE', cookie: passwordLogin.cookie, body: { password } });
        assert.equal(unlinked.response.status, 200);
      });

      await t.test('unknown provider callback errors map to a fixed safe reason', async () => {
        const key = createHash('sha256').update(`account-link:${a.id}`).digest('hex');
        await fixtures.query('DELETE FROM auth_attempts WHERE key=$1', [key]);
        const start = await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: cookieA, body: { password } });
        assert.equal(start.response.status, 200, `link initiation status=${start.response.status} code=${start.json?.error}`);
        const googleURL = new URL(start.json.url);
        const callback = new URL(googleURL.searchParams.get('redirect_uri'));
        callback.searchParams.set('error', 'constructor');
        callback.searchParams.set('error_description', 'raw provider details must never reach browser');
        callback.searchParams.set('state', googleURL.searchParams.get('state'));
        const result = await request(base, callback.pathname + callback.search, { cookie: start.cookie });
        const location = result.response.headers.get('location') || '';
        assert.ok(location, `provider error callback status=${result.response.status}`);
        const safeURL = new URL(location, base);
        assert.equal(safeURL.searchParams.get('auth'), 'google_link_error');
        assert.equal(safeURL.searchParams.get('reason'), 'link_failed');
        assert.equal(location.includes('error_description'), false);
        assert.equal(location.includes('raw provider details'), false);
      });

      await t.test('account-link limiter returns Retry-After for the active 15-minute window', async () => {
        const limiterLogin = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        assert.equal(limiterLogin.response.status, 200);
        const key = createHash('sha256').update(`account-link:${a.id}`).digest('hex');
        await fixtures.query('DELETE FROM auth_attempts WHERE key=$1', [key]);
        const attempts = [];
        for (let index = 0; index < 6; index++) attempts.push(await request(base, '/api/v1/auth/accounts/google/link', { method: 'POST', cookie: limiterLogin.cookie, body: { password } }));
        assert.equal(attempts[5].response.status, 429);
        assert.equal(attempts[5].json.error, 'rate_limited');
        const retryAfter = Number(attempts[5].response.headers.get('retry-after'));
        assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 900, `Retry-After=${attempts[5].response.headers.get('retry-after')}`);
        const currentWindow = await fixtures.query("SELECT attempts,GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_start+INTERVAL '15 minutes'-NOW())))::int AS remaining FROM auth_attempts WHERE key=$1", [key]);
        assert.equal(currentWindow.rows[0].attempts, 6);
        assert.ok(Math.abs(currentWindow.rows[0].remaining - retryAfter) <= 1, `dbRemaining=${currentWindow.rows[0].remaining} header=${retryAfter}`);
      });

      await t.test('browser exchange issues a Better Auth session accepted by account APIs and logout', async () => {
        const code = randomBytes(32).toString('base64url');
        const verifier = randomBytes(32).toString('base64url');
        const codeHash = createHash('sha256').update(code).digest('base64url');
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        const redirectUri = 'http://127.0.0.1:43127/callback';
        await fixtures.query(
          "INSERT INTO native_auth_codes(code_hash,user_id,intent,redirect_uri,code_challenge,expires_at) VALUES($1,$2,'sign-in',$3,$4,NOW()+INTERVAL '120 seconds')",
          [codeHash, solo.id, redirectUri, challenge],
        );
        const exchanged = await request(base, '/api/v1/auth/native/browser/exchange', {
          method: 'POST', body: { code, verifier, redirectUri },
        });
        assert.equal(exchanged.response.status, 200, JSON.stringify(exchanged.json));
        assert.match(exchanged.cookie, /(?:__Secure-)?fintrack\.session_token=/);
        assert.equal(exchanged.json.user.id, solo.id);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: exchanged.cookie })).json.user.id, solo.id);
        const settings = await request(base, '/api/v1/auth/accounts', { cookie: exchanged.cookie });
        assert.equal(settings.response.status, 200, JSON.stringify(settings.json));
        assert.equal(settings.json.googleLinked, true);
        const loggedOut = await request(base, '/api/v1/auth/logout', { method: 'POST', cookie: exchanged.cookie });
        assert.equal(loggedOut.response.status, 200);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: exchanged.cookie })).response.status, 401);
      });

      await t.test('browser broker sign-in requires Google callback, consent, state, PKCE, and one-use exchange', async () => {
        const verifier = randomBytes(32).toString('base64url');
        const state = randomBytes(32).toString('base64url');
        const redirectUri = 'http://127.0.0.1:43129/callback';
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        const flow = await browserGoogleCallback(base, 'isolated', {
          intent: 'sign-in', redirectUri, state, challenge,
        }, { fixtureFile });
        assert.equal(flow.approval.response.status, 200);
        assert.match(flow.approval.text, /Isolated Owner/);
        const unauthorizedPage = await request(base, flow.approvalURL.pathname + flow.approvalURL.search);
        assert.ok(unauthorizedPage.response.status >= 300 && unauthorizedPage.response.status < 400);
        const flowHash = createHash('sha256').update(flow.approvalURL.searchParams.get('flow')).digest('hex');
        const untrustedFlow = await fixtures.query('SELECT user_id FROM native_auth_flows WHERE token_hash=$1', [flowHash]);
        assert.equal(untrustedFlow.rows[0].user_id, null, 'untrusted GET must not bind the flow');

        const signedIn = await request(base, '/api/v1/auth/me', { cookie: flow.cookie });
        assert.equal(signedIn.json.user.id, solo.id);
        const authorized = await request(base, '/api/v1/auth/native/browser/authorize', {
          method: 'POST', cookie: flow.cookie,
          body: { flow: flow.approvalURL.searchParams.get('flow'), consent: true, userId: solo.id },
        });
        assert.equal(authorized.response.status, 200, JSON.stringify(authorized.json));
        const callback = new URL(authorized.json.redirectUri);
        assert.equal(callback.origin, 'http://127.0.0.1:43129');
        assert.equal(callback.pathname, '/callback');
        assert.equal(callback.searchParams.get('state'), state);
        const exchange = await request(base, '/api/v1/auth/native/browser/exchange', {
          method: 'POST', body: { code: callback.searchParams.get('code'), verifier, redirectUri },
        });
        assert.equal(exchange.response.status, 200, JSON.stringify(exchange.json));
        assert.equal(exchange.json.user.id, solo.id);
        assert.equal((await request(base, '/api/v1/auth/me', { cookie: exchange.cookie })).json.user.id, solo.id);
        const replay = await request(base, '/api/v1/auth/native/browser/exchange', {
          method: 'POST', body: { code: callback.searchParams.get('code'), verifier, redirectUri },
        });
        assert.equal(replay.response.status, 400);
      });

      await t.test('browser broker link preserves the password account ID and requires confirmation', async () => {
        const login = await request(base, '/api/v1/auth/login', { method: 'POST', body: { email: 'linked@example.test', password } });
        const verifier = randomBytes(32).toString('base64url');
        const state = randomBytes(32).toString('base64url');
        const redirectUri = 'http://127.0.0.1:43130/callback';
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        const startBody = { intent: 'link', redirectUri, state, challenge, expectedUserId: a.id, password, linkConfirmed: false };
        const unconfirmed = await request(base, '/api/v1/auth/native/browser/start', { method: 'POST', cookie: login.cookie, body: startBody });
        assert.equal(unconfirmed.response.status, 400);
        assert.equal(unconfirmed.json.error, 'link_confirmation_required');
        startBody.linkConfirmed = true;
        const flow = await browserGoogleCallback(base, 'matched', startBody, { cookie: login.cookie, fixtureFile });
        assert.equal(flow.approval.response.status, 200);
        assert.match(flow.approval.text, /Password Owner/);
        const authorized = await request(base, '/api/v1/auth/native/browser/authorize', {
          method: 'POST', cookie: flow.cookie,
          body: { flow: flow.approvalURL.searchParams.get('flow'), consent: true, userId: a.id },
        });
        assert.equal(authorized.response.status, 200, JSON.stringify(authorized.json));
        const callback = new URL(authorized.json.redirectUri);
        assert.equal(callback.searchParams.get('state'), state);
        const exchange = await request(base, '/api/v1/auth/native/browser/exchange', {
          method: 'POST', body: { code: callback.searchParams.get('code'), verifier, redirectUri },
        });
        assert.equal(exchange.response.status, 200, JSON.stringify(exchange.json));
        assert.equal(exchange.json.user.id, a.id);
        assert.equal((await request(base, '/api/v1/auth/accounts', { cookie: exchange.cookie })).json.googleLinked, true);
        assert.deepEqual((await request(base, '/api/v1/bootstrap', { cookie: exchange.cookie })).json.data, a.data);
      });

      await t.test('logout revokes its session', async () => {
        const logout = await request(base, '/api/v1/auth/logout', { method: 'POST', cookie: cookieA });
        assert.equal(logout.response.status, 200);
        assert.equal((await request(base, '/api/v1/bootstrap', { cookie: cookieHeader(logout.response) })).response.status, 401);
      });
    } finally { await fixtures.end(); }
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), new Promise(resolveWait => setTimeout(resolveWait, 5000))]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
    if (process.env.DATABASE_URL === dbURL.toString()) {
      await db().end().catch(() => undefined);
      if (previousDatabaseURL === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseURL;
    }
    if (created) await admin.query(`DROP DATABASE "${dbName}" WITH (FORCE)`);
    if (fixtureDir) await rm(fixtureDir, { recursive: true, force: true });
    await admin.end();
  }
});

function requireNext() {
  return resolve(root, 'node_modules/next/dist/bin/next');
}
