import assert from 'node:assert/strict';
import test from 'node:test';
import { validateOperation } from '../dist/wallet/operation.js';

const sample = {
  accountFromId: 101,
  accountToId: 102,
  idempotencyKey: 'test-1',
  amount: '1.00',
};

test('accepts cents and the largest NUMERIC(18,2) without float conversion', () => {
  for (const [amount, expected] of [
    ['1', '1.00'],
    ['0.1', '0.10'],
    ['0.01', '0.01'],
    ['9999999999999999.99', '9999999999999999.99'],
  ]) {
    const value = validateOperation({ ...sample, amount });
    assert.equal(value.amount.toFixed(2), expected);
  }
});

test('rejects invalid amounts before the database could round them', () => {
  for (const amount of [
    '0',
    '0.0',
    '0.00',
    '-1',
    '1.000',
    '1.009',
    '1e3',
    '1.',
    'NaN',
    'Infinity',
    '1,00',
    ' 1',
    '+1',
    '1\n',
    '10000000000000000',
  ]) {
    assert.throws(() => validateOperation({ ...sample, amount }), {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }
});

test('rejects invalid accounts and keys', () => {
  for (const changes of [
    { accountFromId: 0 },
    { accountToId: -2 },
    { accountToId: 101 },
    { accountFromId: null, accountToId: null },
    { idempotencyKey: '' },
    { idempotencyKey: 'x'.repeat(129) },
    { idempotencyKey: 'invalid key' },
  ]) {
    assert.throws(() => validateOperation({ ...sample, ...changes }), {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }
});
