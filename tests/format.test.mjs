import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAmountInput, formatGramInput, normalizeGramInput, parseGramInput } from '../src/lib/format.ts';

test('amount inputs group thousands with Indonesian dot separators', () => {
  assert.equal(formatAmountInput('100000'), '100.000');
  assert.equal(formatAmountInput('1234567890'), '1.234.567.890');
  assert.equal(formatAmountInput('100.000'), '100.000');
  assert.equal(formatAmountInput(''), '');
});

test('gold gram input accepts Indonesian decimals up to six places', () => {
  assert.equal(normalizeGramInput('0,012800'), '0,012800');
  assert.equal(normalizeGramInput('1.23456789'), '1,234567');
  assert.equal(parseGramInput('0,0128'), 0.0128);
  assert.equal(formatGramInput(0.0128), '0,0128');
});
