import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const { WALLET_URL, WALLET_API_KEY } = process.env;
assert.ok(
  WALLET_URL && WALLET_API_KEY,
  'Run make test against an isolated Compose database.',
);

async function request(query, variables = {}) {
  const response = await fetch(WALLET_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${WALLET_API_KEY}`,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  const replica = response.headers.get('x-wallet-replica');
  assert.ok(replica);
  return { ...result, replica };
}

function success(result) {
  assert.equal(result.errors, undefined, JSON.stringify(result.errors));
  return result.data;
}

function failed(result, code) {
  assert.equal(
    result.errors?.[0].extensions.code,
    code,
    JSON.stringify(result),
  );
  assert.equal(result.errors[0].extensions.stacktrace, undefined);
}

async function user(name) {
  return success(
    await request(
      `query($name: String!) {
    user(name: $name) {
      name
      accounts { id currency balance available }
      monthlyStats { month currency income expense count }
    }
  }`,
      { name },
    ),
  ).user;
}

function operation(kind, accounts, amount, key) {
  return request(
    `mutation($amount:String!,$key:String!) {
    receipt: ${kind}(${accounts}, amount:$amount, idempotencyKey:$key) {
      id amount status accountFromId accountToId createdAt
    }
  }`,
    { amount, key },
  );
}

function concurrent(count, task) {
  return Promise.all(Array.from({ length: count }, (_, i) => task(i)));
}

test('rejects unauthenticated access when a service key is configured', async () => {
  const response = await fetch(WALLET_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '{ping}' }),
  });
  assert.equal(response.status, 401);
});

test('the three complete responses in README are reproducible', async () => {
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8',
  );
  const snapshots = [...readme.matchAll(/```json\n([\s\S]*?)\n```/g)].map(
    ([, json]) => JSON.parse(json),
  );
  assert.deepEqual(
    snapshots.map((s) => s.data.user.name),
    ['Alice', 'Bob', 'Charlie'],
  );
  for (const snapshot of snapshots) {
    const { name } = snapshot.data.user;
    const result = await request(
      `query ($name: String!) {
      user(name: $name) {
        name accounts { currency balance available transactions { amount createdAt } }
        monthlyStats { month income expense count }
      }
    }`,
      { name },
    );
    assert.deepEqual(success(result), snapshot.data);
  }
});

test('name lookup is exact, with empty lists for a user without accounts', async () => {
  assert.equal(await user('ALICE'), null);
  assert.deepEqual(await user('Dave'), {
    name: 'Dave',
    accounts: [],
    monthlyStats: [],
  });
  assert.equal((await user('alice')).accounts[0].id, 401);
});

test('only unresolved outgoing holds reduce available funds', async () => {
  const { accounts, monthlyStats } = await user('Alice');
  assert.deepEqual(
    accounts.map((a) => [a.id, a.balance, a.available]),
    [
      [101, '5723.68', '5423.68'],
      [102, '501.23', '301.23'],
      [103, '972.62', '972.62'],
      [104, '0.00', '0.00'],
    ],
  );
  assert.deepEqual(
    monthlyStats.filter((s) => s.month === '2026-02'),
    [
      {
        month: '2026-02',
        currency: 'EUR',
        income: '1012.00',
        expense: '59.97',
        count: 4,
      },
      {
        month: '2026-02',
        currency: 'USD',
        income: '226.77',
        expense: '1212.33',
        count: 10,
      },
    ],
  );
  const bob = await user('Bob');
  assert.equal(bob.accounts[2].available, '116.67');
  assert.deepEqual(bob.monthlyStats.at(-1), {
    month: '2026-04',
    currency: 'USD',
    income: '400.00',
    expense: '400.00',
    count: 2,
  });
  const charlie = await user('Charlie');
  assert.equal(charlie.monthlyStats[0].month, '2026-01');
  assert.equal(charlie.accounts[1].available, '0.00');
});

test('paginates history per account with stable ordering including non-posted entries', async () => {
  const data = success(
    await request(`{user(name:"Alice",transactionLimit:1,transactionOffset:1){
    accounts { history: transactions { id status } }
  }}`),
  );
  assert.deepEqual(
    data.user.accounts.map((a) => a.history.map((t) => t.id)),
    [[32], [31], [38], []],
  );
  assert.equal(data.user.accounts[0].history[0].status, 'HELD');
  failed(
    await request('{user(name:"Bob",transactionLimit:101){name}}'),
    'BAD_USER_INPUT',
  );
});

test('invalid operations leave the ledger untouched', async () => {
  const before = await user('Alice');
  failed(
    await operation('withdraw', 'accountId:101', '5423.69', 'too-much'),
    'INSUFFICIENT_FUNDS',
  );
  failed(
    await operation('deposit', 'accountId:101', '0.001', 'tiny'),
    'BAD_USER_INPUT',
  );
  failed(
    await operation(
      'transfer',
      'fromAccountId:101,toAccountId:101',
      '1',
      'same',
    ),
    'BAD_USER_INPUT',
  );
  failed(
    await operation('transfer', 'fromAccountId:101,toAccountId:103', '1', 'fx'),
    'CURRENCY_MISMATCH',
  );
  failed(
    await operation(
      'transfer',
      'fromAccountId:101,toAccountId:9999',
      '1',
      'missing',
    ),
    'ACCOUNT_NOT_FOUND',
  );
  assert.deepEqual(await user('Alice'), before);
});

test('retries across replicas post a single credit and cannot change its payload', async () => {
  const deposits = await concurrent(12, () =>
    operation('deposit', 'accountId:104', '1.00', 'one-credit'),
  );
  assert.equal(new Set(deposits.map((r) => r.replica)).size, 2);
  const receipts = deposits.map((r) => success(r).receipt);
  assert.equal(new Set(receipts.map((r) => r.id)).size, 1);
  assert.equal(receipts[0].id, 71);
  assert.equal(receipts[0].status, 'COMPLETED');
  assert.deepEqual(
    success(await operation('deposit', 'accountId:104', '1', 'one-credit'))
      .receipt,
    receipts[0],
  );
  failed(
    await operation('deposit', 'accountId:104', '1.01', 'one-credit'),
    'IDEMPOTENCY_CONFLICT',
  );
  assert.equal((await user('Alice')).accounts[3].balance, '1.00');
});

test('concurrent withdrawals on both replicas cannot spend the same cent twice', async () => {
  const attempts = await concurrent(24, (i) =>
    operation('withdraw', 'accountId:104', '0.10', `debit-${i}`),
  );
  assert.equal(new Set(attempts.map((r) => r.replica)).size, 2);
  const rejected = attempts.filter((r) => r.errors);
  assert.equal(rejected.length, 14);
  for (const result of rejected) failed(result, 'INSUFFICIENT_FUNDS');
  assert.equal((await user('Alice')).accounts[3].available, '0.00');
});

test('one transfer updates both accounts once and retries return the same receipt', async () => {
  const send = () =>
    operation(
      'transfer',
      'fromAccountId:101,toAccountId:201',
      '20.01',
      'send-once',
    );
  const receipt = success(await send()).receipt;
  assert.deepEqual(success(await send()).receipt, receipt);
  assert.equal(receipt.accountFromId, 101);
  assert.equal(receipt.accountToId, 201);
  assert.equal((await user('Alice')).accounts[0].balance, '5703.67');
  assert.equal((await user('Bob')).accounts[0].balance, '640.58');
});

test('opposite transfers avoid deadlock and own transfers do not inflate statistics', async () => {
  const before = await user('Alice');
  const results = await concurrent(12, (i) =>
    operation(
      'transfer',
      i % 2
        ? 'fromAccountId:102,toAccountId:101'
        : 'fromAccountId:101,toAccountId:102',
      '1.23',
      `opposite-${i}`,
    ),
  );
  for (const r of results) success(r);
  assert.deepEqual(await user('Alice'), before);
});

test('a concurrent transfer and withdrawal compete for the same available funds', async () => {
  const results = await Promise.all([
    operation(
      'transfer',
      'fromAccountId:203,toAccountId:202',
      '116.67',
      'drain-transfer',
    ),
    operation('withdraw', 'accountId:203', '116.67', 'drain-debit'),
  ]);
  assert.equal(results.filter((r) => r.errors).length, 1);
  failed(
    results.find((r) => r.errors),
    'INSUFFICIENT_FUNDS',
  );
  const bob = await user('Bob');
  assert.equal(bob.accounts[2].available, '0.00');
  assert.equal(bob.accounts[2].balance, '33.33');
  assert.equal(
    bob.accounts[1].balance,
    results[0].errors ? '309.40' : '426.07',
  );
});

test('one key cannot post different operations on disjoint accounts', async () => {
  const results = await Promise.all([
    operation('deposit', 'accountId:501', '2', 'collision'),
    operation('deposit', 'accountId:401', '3', 'collision'),
  ]);
  assert.equal(results.filter((r) => r.errors).length, 1);
  failed(
    results.find((r) => r.errors),
    'IDEMPOTENCY_CONFLICT',
  );
  const charlotte = (await user('Charlotte')).accounts[0];
  const lowercase = (await user('alice')).accounts[0];
  assert.deepEqual(
    [charlotte.balance, lowercase.balance],
    results[0].errors ? ['119.77', '142.99'] : ['121.77', '139.99'],
  );
});

test('preserves cents beyond the safe integer range on both writes and reads', async () => {
  const amount = '9999999999999999.99';
  const entry = success(
    await operation('deposit', 'accountId:1001', amount, 'large'),
  );
  assert.equal(entry.receipt.amount, amount);
  assert.equal(
    (await user('Alice Jr')).accounts[0].balance,
    '10000000000000999.98',
  );
  success(await operation('withdraw', 'accountId:1001', amount, 'large-debit'));
  assert.equal((await user('Alice Jr')).accounts[0].available, '999.99');
});
