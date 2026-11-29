import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchGoldpriceSpot } from '../src/server/goldprice.ts';

const spot = { symbol: 'XAU', quote_currency: 'USD', unit: 'troy_ounce', contract_type: 'spot', price: '4164.22', is_stale: false, computed_at: '2026-10-19T12:45:06.720397+00:00' };

test('Goldprice 401 stops immediately with a missing-or-invalid-key error', async () => {
  let calls = 0;
  await assert.rejects(fetchGoldpriceSpot({ apiKey: 'test-key', fetcher: async () => { calls += 1; return new Response('{}', { status: 401 }); } }), error => {
    assert.equal(error.status, 401);
    assert.match(error.message, /GOLDPRICE_API_KEY belum diatur atau tidak valid/);
    return true;
  });
  assert.equal(calls, 1);

  let missingKeyCalls = 0;
  await assert.rejects(fetchGoldpriceSpot({ apiKey: '', fetcher: async () => { missingKeyCalls += 1; return new Response('{}'); } }), error => error.status === 401);
  assert.equal(missingKeyCalls, 0);
});

test('Goldprice 429 waits Retry-After then retries, but stops when wait exceeds a minute', async () => {
  const waits = [];
  let calls = 0;
  const result = await fetchGoldpriceSpot({
    apiKey: 'test-key',
    wait: async milliseconds => { waits.push(milliseconds); },
    fetcher: async (url, options) => {
      calls += 1;
      assert.equal(url, 'https://api.goldprice.dev/v1/spot/XAU-USD-SPOT');
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      return calls === 1
        ? new Response('{}', { status: 429, headers: { 'Retry-After': '2' } })
        : new Response(JSON.stringify(spot), { status: 200 });
    },
  });
  assert.equal(result.price, '4164.22');
  assert.deepEqual(waits, [2000]);
  assert.equal(calls, 2);

  let longWaitCalls = 0;
  await assert.rejects(fetchGoldpriceSpot({ apiKey: 'test-key', wait: async () => assert.fail('long waits must not be retried'), fetcher: async () => {
    longWaitCalls += 1;
    return new Response('{}', { status: 429, headers: { 'Retry-After': '61' } });
  } }), error => {
    assert.equal(error.status, 429);
    assert.match(error.message, /tunggu 61 detik/);
    return true;
  });
  assert.equal(longWaitCalls, 1);

  let invalidRetryCalls = 0;
  await assert.rejects(fetchGoldpriceSpot({ apiKey: 'test-key', fetcher: async () => {
    invalidRetryCalls += 1;
    return new Response('{}', { status: 429 });
  } }), error => error.status === 429 && /Retry-After/.test(error.message));
  assert.equal(invalidRetryCalls, 1);

  let cappedCalls = 0;
  await assert.rejects(fetchGoldpriceSpot({ apiKey: 'test-key', wait: async () => {}, fetcher: async () => {
    cappedCalls += 1;
    return new Response('{}', { status: 429, headers: { 'Retry-After': '0' } });
  } }), /setelah tiga kali percobaan ulang/);
  assert.equal(cappedCalls, 4);
});
