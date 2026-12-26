import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { hash, compare } from 'bcryptjs';
import { Client } from 'pg';
import { SMTPServer } from 'smtp-server';

const testUrl = process.env.FINTRACK_TEST_DATABASE_URL;
const safeUrl = (() => {
  try {
    const url = new URL(testUrl);
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && /(?:^|_)test$/.test(url.pathname.slice(1));
  } catch { return false; }
})();
const enabled = Boolean(testUrl) && safeUrl;

test('email OTP reset uses local PostgreSQL and mock SMTP', { skip: !enabled }, async t => {
  const database = new Client({ connectionString: testUrl });
  await database.connect();
  const received = [];
  const smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onAuth(auth, _session, callback) { callback(null, { user: auth.username }); },
    onData(stream, _session, callback) {
      let message = '';
      stream.on('data', chunk => { message += chunk.toString(); });
      stream.on('end', () => { received.push(message); callback(); });
    },
  });
  const smtpListening = once(smtp.server, 'listening');
  smtp.listen(0, '127.0.0.1');
  await smtpListening;
  const smtpPort = smtp.server.address().port;
  const reserve = createServer();
  const appListening = once(reserve, 'listening');
  reserve.listen(0, '127.0.0.1');
  await appListening;
  const appPort = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const appUrl = `http://localhost:${appPort}`;
  const fakeSecret = randomUUID() + randomUUID();
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(appPort)], {
    cwd: process.cwd(),
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL: testUrl,
      APP_URL: appUrl,
      BETTER_AUTH_SECRET: fakeSecret,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtpPort),
      SMTP_USER: 'support@fintrack.test',
      SMTP_PASSWORD: 'mock-only',
      SMTP_SECURE: 'false',
    },
  });
  t.after(async () => {
    app.kill('SIGTERM');
    smtp.close();
    await database.end();
  });

  async function ready() {
    const until = Date.now() + 60_000;
    while (Date.now() < until) {
      try {
        const response = await fetch(`${appUrl}/api/v1/auth/password-reset/request`, { method: 'POST', headers: { origin: appUrl, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'schema@fintrack.test' }) });
        if (response.status !== 503) return;
      } catch { /* Next is starting. */ }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error('Next test server did not start');
  }
  await ready();
  const credentialUser = randomUUID();
  const googleUser = randomUUID();
  const email = 'otp-test@fintrack.test';
  const googleEmail = 'google-only@fintrack.test';
  const oldPassword = 'Old-password-42';
  const oldHash = await hash(oldPassword, 12);
  await database.query('INSERT INTO users(id,name,email,password_hash,email_verified,created_at,updated_at) VALUES($1,$2,$3,$4,true,NOW(),NOW()),($5,$6,$7,NULL,true,NOW(),NOW())', [credentialUser, 'OTP Test', email, oldHash, googleUser, 'Google only', googleEmail]);
    await database.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES($1,$2,'credential',$3,$4,NOW(),NOW()),($5,$6,'google',$7,NULL,NOW(),NOW())", [randomUUID(), credentialUser, credentialUser, oldHash, randomUUID(), 'google-subject-test', googleUser]);
  await database.query('INSERT INTO finance_data(user_id,data) VALUES($1,$2)', [credentialUser, JSON.stringify({ marker: 'preserved' })]);
  await database.query("INSERT INTO auth_sessions(id,token,user_id,expires_at,created_at,updated_at) VALUES($1,'auth-test-session',$2,NOW()+INTERVAL '1 day',NOW(),NOW())", [randomUUID(), credentialUser]);
  await database.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')", ['a'.repeat(64), credentialUser]);

  let ipCounter = 0;
  async function call(path, body, sourceIp = `10.22.0.${++ipCounter}`) {
    const response = await fetch(`${appUrl}/api/v1/auth/password-reset/${path}`, {
      method: 'POST', headers: { origin: appUrl, 'content-type': 'application/json', 'x-forwarded-for': sourceIp }, body: JSON.stringify(body),
    });
    return { response, body: await response.json() };
  }
  async function login(password) {
    const response = await fetch(`${appUrl}/api/v1/auth/login`, {
      method: 'POST', headers: { origin: appUrl, 'content-type': 'application/json', 'x-forwarded-for': `10.23.0.${++ipCounter}` },
      body: JSON.stringify({ email, password }),
    });
    return response;
  }
  async function latestOtp(previousCount) {
    const until = Date.now() + 10_000;
    while (received.length <= previousCount && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(received.length > previousCount, 'a new mock SMTP delivery arrived');
    const contents = received.at(-1) ?? '';
    const code = contents.match(/(?:adalah|is)\s+(\d{6})/i)?.[1];
    assert.ok(code, 'mock SMTP captured an OTP message');
    return code;
  }
  async function clearCooldown(targetEmail) {
    const key = createHash('sha256').update(`password-reset:email:${targetEmail}`).digest('hex');
    await database.query('DELETE FROM auth_attempts WHERE key=$1', [key]);
  }

  await t.test('generic request, cooldown, OTP verify, one-use reset, sessions revoked, finance preserved', async () => {
    const unknown = await call('request', { email: 'nobody@fintrack.test' });
    assert.equal(unknown.response.status, 200);
    assert.match(unknown.body.message, /Jika email terdaftar/);
    assert.equal(received.length, 0);

    const previousMessages = received.length;
    const requested = await call('request', { email });
    assert.equal(requested.response.status, 200);
    assert.match(requested.body.message, /Jika email terdaftar/);
    const code = await latestOtp(previousMessages);
    const blocked = await call('request', { email });
    assert.equal(blocked.response.status, 429);
    assert.ok(Number(blocked.response.headers.get('retry-after')) >= 59 && Number(blocked.response.headers.get('retry-after')) <= 60);
    const lifetime = await database.query(
      "SELECT EXTRACT(EPOCH FROM expires_at-created_at)::INTEGER AS seconds FROM auth_verifications WHERE identifier=$1 ORDER BY created_at DESC,id DESC LIMIT 1", [`forget-password-otp-${email}`],
    );
    assert.ok(lifetime.rows[0].seconds >= 239 && lifetime.rows[0].seconds <= 240);

    const wrong = await call('verify', { email, otp: '000000' === code ? '000001' : '000000' });
    assert.equal(wrong.response.status, 400);
    assert.equal(wrong.body.error, 'Kode atau email tidak valid, kedaluwarsa, atau tidak dapat digunakan.');
    const verified = await call('verify', { email, otp: code });
    assert.equal(verified.response.status, 200);
    assert.equal(typeof verified.body.token, 'string');
    const token = verified.body.token;
    const wrongEmailReset = await call('reset', { email: 'nobody@fintrack.test', token, password: 'New-password-99' });
    assert.equal(wrongEmailReset.response.status, 400);
    const reset = await call('reset', { email, token, password: 'New-password-99' });
    assert.equal(reset.response.status, 200);
    assert.deepEqual(reset.body, { ok: true });
    const replay = await call('reset', { email, token, password: 'Another-password-88' });
    assert.equal(replay.response.status, 400);
    const stored = await database.query('SELECT password FROM auth_accounts WHERE user_id=$1 AND provider_id=$2', [credentialUser, 'credential']);
    assert.equal(await compare('New-password-99', stored.rows[0].password), true);
    assert.equal((await database.query('SELECT 1 FROM auth_sessions WHERE user_id=$1', [credentialUser])).rowCount, 0);
    assert.equal((await database.query('SELECT 1 FROM sessions WHERE user_id=$1', [credentialUser])).rowCount, 0);
    assert.deepEqual((await database.query('SELECT data FROM finance_data WHERE user_id=$1', [credentialUser])).rows[0].data, { marker: 'preserved' });
    assert.equal((await login('New-password-99')).status, 200);
    assert.equal((await login(oldPassword)).status, 401);
  });

  await t.test('google-only and unknown addresses receive no email; credential state change invalidates OTP', async () => {
    const google = await call('request', { email: googleEmail });
    assert.equal(google.response.status, 200);
    assert.equal(received.length, 1);
    const googleVerify = await call('verify', { email: googleEmail, otp: '123456' });
    assert.equal(googleVerify.response.status, 400);

    await clearCooldown(email);
    let previousMessages = received.length;
    const issued = await call('request', { email });
    assert.equal(issued.response.status, 200);
    const staleCode = await latestOtp(previousMessages);
    await database.query("UPDATE auth_accounts SET password=$1,updated_at=NOW() WHERE user_id=$2 AND provider_id='credential'", [await hash('Concurrent-password-55', 12), credentialUser]);
    const staleVerify = await call('verify', { email, otp: staleCode });
    assert.equal(staleVerify.response.status, 400);
  });

  await t.test('failed OTP attempts are bounded and concurrency yields one proof', async () => {
    await clearCooldown(email);
    let previousMessages = received.length;
    const issued = await call('request', { email });
    assert.equal(issued.response.status, 200);
    const code = await latestOtp(previousMessages);
    const incorrect = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) assert.equal((await call('verify', { email, otp: incorrect })).response.status, 400);
    assert.equal((await call('verify', { email, otp: code })).response.status, 400);

    await clearCooldown(email);
    previousMessages = received.length;
    const next = await call('request', { email });
    assert.equal(next.response.status, 200);
    const nextCode = await latestOtp(previousMessages);
    const results = await Promise.all([call('verify', { email, otp: nextCode }), call('verify', { email, otp: nextCode })]);
    assert.equal(results.filter(result => result.response.status === 200).length, 1);
  });

  await t.test('resend invalidates old code and expiry is enforced', async () => {
    await clearCooldown(email);
    let previousMessages = received.length;
    const first = await call('request', { email });
    assert.equal(first.response.status, 200);
    const firstCode = await latestOtp(previousMessages);
    let secondCode = firstCode;
    for (let i = 0; i < 4 && secondCode === firstCode; i++) {
      await clearCooldown(email);
      previousMessages = received.length;
      assert.equal((await call('request', { email })).response.status, 200);
      secondCode = await latestOtp(previousMessages);
    }
    assert.notEqual(secondCode, firstCode);
    assert.equal((await call('verify', { email, otp: firstCode })).response.status, 400);
    assert.equal((await call('verify', { email, otp: secondCode })).response.status, 200);

    await clearCooldown(email);
    previousMessages = received.length;
    assert.equal((await call('request', { email })).response.status, 200);
    const expiredCode = await latestOtp(previousMessages);
    const emailOtp = `forget-password-otp-${email}`;
    await database.query("UPDATE auth_verifications SET expires_at=NOW()-INTERVAL '1 second' WHERE identifier IN ($1,$2)", [emailOtp, `forget-password-state:${email}`]);
    assert.equal((await call('verify', { email, otp: expiredCode })).response.status, 400);
  });

  await t.test('IP request rate limit responds 429 for repeated source IP', async () => {
    const sourceIp = '10.99.0.8';
    const statuses = [];
    for (let i = 0; i < 9; i++) statuses.push((await call('request', { email: `unknown-${i}@fintrack.test` }, sourceIp)).response.status);
    assert.equal(statuses.at(-1), 429);
    assert.ok(statuses.slice(0, 8).every(status => status === 200));
  });
});
