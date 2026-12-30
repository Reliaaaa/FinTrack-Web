import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeFor, consumeFlowOnce, digest, matchesNativeIntent, opaque, validLoopback } from '../src/server/native-browser-core.ts';

test('only exact loopback callback URI on 127.0.0.1 with port is accepted', () => {
  assert.equal(validLoopback('http://127.0.0.1:43127/callback'), true);
  for (const value of [
    'https://127.0.0.1:43127/callback', 'http://localhost:43127/callback', 'http://[::1]:43127/callback',
    'http://127.0.0.1/callback', 'http://127.0.0.1:43127/other', 'http://127.0.0.1:43127/callback?x=1',
    'http://127.0.0.1:43127/callback#x', 'http://evil.invalid/callback', 'not a url',
  ]) assert.equal(validLoopback(value), false, value);
});

test('opaque values and S256 challenge match PKCE encoding', () => {
  const verifier = opaque();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.match(challengeFor(verifier), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(digest('x').length, 64);
});

test('desktop link flow is bound to its expected account and intent', () => {
  assert.equal(matchesNativeIntent('link', 'link', 'account-1', 'account-1'), true);
  assert.equal(matchesNativeIntent('link', 'sign-in', 'account-1', 'account-1'), false);
  assert.equal(matchesNativeIntent('link', 'link', 'account-1', 'account-2'), false);
  assert.equal(matchesNativeIntent('link', 'link', undefined, 'account-1'), false);
  assert.equal(matchesNativeIntent('sign-in', 'sign-in', undefined, 'account-2'), true);
  assert.equal(matchesNativeIntent('sign-in', 'sign-in', 'account-2', 'account-2'), false);
});

test('flow consumption is single-use and expired flows are rejected', async () => {
  const now = 10_000;
  const token = 'test-flow-token';
  const row = { user_id: 'account-1', intent: 'link', redirect_uri: 'http://127.0.0.1:43127/callback' };
  const flow = { tokenHash: digest(token), expiresAt: now + 1, row };
  const mockQuery = async (sql, params) => {
    assert.match(sql, /^DELETE FROM native_auth_flows/);
    assert.match(sql, /expires_at>NOW\(\).*RETURNING/);
    if (params[0] !== flow.tokenHash || flow.expiresAt <= now) return { rows: [] };
    const consumed = flow.row;
    flow.row = undefined;
    return { rows: consumed ? [consumed] : [] };
  };
  assert.deepEqual(await consumeFlowOnce(mockQuery, token), row);
  assert.equal(await consumeFlowOnce(mockQuery, token), undefined, 'a replay must not return a consumed flow');

  flow.row = row;
  flow.expiresAt = now;
  assert.equal(await consumeFlowOnce(mockQuery, token), undefined, 'an expired flow must not be consumed');
});
