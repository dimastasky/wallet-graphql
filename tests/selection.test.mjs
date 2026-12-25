import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSchema, graphql } from 'graphql';
import { walletSelection } from '../dist/wallet/selection.js';

const schema = buildSchema(`
  type Query { user: User }
  type User { name: String, accounts: [Account!], monthlyStats: [String!] }
  type Account { balance: String, transactions: [String!] }
`);

async function plan(source, variableValues) {
  let selected;
  const rootValue = {
    user(_args, _context, info) {
      selected = walletSelection(info);
      return null;
    },
  };
  const result = await graphql({ schema, source, variableValues, rootValue });
  assert.equal(result.errors, undefined);
  return selected;
}

test('skips all nested reads for a name-only selection', async () => {
  assert.deepEqual(await plan('{user{name}}'), {
    accounts: false,
    transactions: false,
    monthlyStats: false,
  });
});

test('respects aliases, merged fields, fragments and directives', async () => {
  const source = `
    query($full: Boolean!) {
      user { accounts { balance } }
      user { ...Details }
    }
    fragment Details on User {
      a: accounts { ... on Account { t: transactions @include(if: $full) } }
      stats: monthlyStats @skip(if: $full)
    }`;
  for (const full of [true, false]) {
    assert.deepEqual(await plan(source, { full }), {
      accounts: true,
      transactions: full,
      monthlyStats: !full,
    });
  }
});
