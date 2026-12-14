import assert from 'node:assert/strict';
import { test } from 'node:test';
import { investmentShare } from '../src/lib/finance.ts';

test('investment share can exceed 100% when liabilities reduce net worth', () => {
  assert.equal(investmentShare(6700, 10000, true), 0.67);
  assert.equal(investmentShare(120, 100, true), 1.2);
  assert.equal(investmentShare(0, 100, true), 0);
});

test('investment share is unavailable for unpriced holdings or nonpositive wealth', () => {
  assert.equal(investmentShare(100, 0, true), null);
  assert.equal(investmentShare(100, -100, true), null);
  assert.equal(investmentShare(100, 100, false), null);
  assert.equal(investmentShare(100, NaN, true), null);
});
