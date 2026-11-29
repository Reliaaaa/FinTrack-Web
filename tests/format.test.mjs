import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAmountInput } from '../src/lib/format.ts';

test('amount inputs group thousands with Indonesian dot separators', () => {
  assert.equal(formatAmountInput('100000'), '100.000');
  assert.equal(formatAmountInput('1234567890'), '1.234.567.890');
  assert.equal(formatAmountInput('100.000'), '100.000');
  assert.equal(formatAmountInput(''), '');
});
