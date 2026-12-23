import { createSign, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fintrack-test-google-key', alg: 'RS256', use: 'sig' };
const nativeFetch = globalThis.fetch;

function fixture(code) {
  return JSON.parse(readFileSync(process.env.FINTRACK_TEST_GOOGLE_FIXTURE_FILE, 'utf8'))[code];
}

function jwks() {
  const records = JSON.parse(readFileSync(process.env.FINTRACK_TEST_GOOGLE_FIXTURE_FILE, 'utf8'));
  return [jwk, ...(records.nativeJwks || [])];
}

function idToken(profile, nonce) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: jwk.kid })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'test-client', sub: profile.sub, email: profile.email, email_verified: profile.email_verified, name: profile.name, nonce, iat: now, exp: now + 3600 })).toString('base64url');
  const input = `${header}.${claims}`;
  const signature = createSign('RSA-SHA256').update(input).sign(privateKey).toString('base64url');
  return `${input}.${signature}`;
}

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
  if (url.hostname === 'oauth2.googleapis.com' && url.pathname === '/token') {
    const form = new URLSearchParams(init?.body);
    const code = form.get('code');
    const record = fixture(code);
    if (!record) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    return Response.json({ access_token: `test-access-${code}`, id_token: idToken(record.profile, record.nonce), token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' });
  }
  if (url.hostname === 'www.googleapis.com' && url.pathname === '/oauth2/v3/certs') return Response.json({ keys: jwks() });
  if (url.hostname === 'openidconnect.googleapis.com' && url.pathname === '/v1/userinfo') {
    const token = (init?.headers?.Authorization || '').replace(/^Bearer test-access-/, '');
    const record = fixture(token);
    if (!record) return new Response('{}', { status: 401 });
    return Response.json(record.profile);
  }
  return nativeFetch(input, init);
};
