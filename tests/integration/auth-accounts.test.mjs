import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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
      await writeFile(fixtureFile, '{}');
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
        assert.equal((await fixtures.query('SELECT COUNT(*)::int AS count FROM users', [])).rows[0].count, 4);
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
