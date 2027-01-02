import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveNativeReturn, nativeCallbackUrl } from '../src/app/native/approve/return-uri.ts';

const code = 'a'.repeat(43);
const state = 'b'.repeat(43);
const callback = `http://127.0.0.1:43129/callback?code=${code}&state=${state}`;

function response(body, ok = true) {
  return { ok, json: async () => body };
}

test('approval follows the JSON redirectUri to the exact loopback callback', async () => {
  const navigations = [];
  await approveNativeReturn(response({ redirectUri: callback }), url => navigations.push(url));
  assert.deepEqual(navigations, [callback]);
});

test('approval refuses malformed or non-loopback callback URLs', async () => {
  for (const value of [
    `http://127.0.0.1:43129/callback?code=${code}&state=${state}&next=x`,
    `http://127.0.0.1:43129/callback?code=${code}&code=${code}&state=${state}`,
    `http://127.0.0.1:43129/callback?code=${code}&state=${state}#fragment`,
    `http://localhost:43129/callback?code=${code}&state=${state}`,
    `http://127.0.0.1:43129/other?code=${code}&state=${state}`,
    `http://user@127.0.0.1:43129/callback?code=${code}&state=${state}`,
    `https://127.0.0.1:43129/callback?code=${code}&state=${state}`,
  ]) assert.equal(nativeCallbackUrl(value), undefined, value);
  const navigations = [];
  await assert.rejects(approveNativeReturn(response({ redirectUri: 'https://example.test/' }), url => navigations.push(url)));
  assert.deepEqual(navigations, []);
});
