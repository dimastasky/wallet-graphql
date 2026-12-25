import { GraphQLError } from 'graphql';
import { Prisma } from '../generated/prisma/client.js';

export interface Operation {
  accountFromId: number | null;
  accountToId: number | null;
  amount: string;
  idempotencyKey: string;
}

export function reject(code: string, message: string): never {
  throw new GraphQLError(message, { extensions: { code } });
}

export function validateOperation(op: Operation) {
  const { accountFromId, accountToId, idempotencyKey, amount } = op;
  const ids = [accountFromId, accountToId].filter((id) => id !== null);
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id < 1)) {
    reject('BAD_USER_INPUT', 'Use positive account IDs.');
  }
  if (accountFromId === accountToId) {
    reject('BAD_USER_INPUT', 'Choose two different accounts.');
  }
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey)) {
    reject('BAD_USER_INPUT', 'Invalid idempotency key.');
  }
  if (!/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(amount)) {
    reject(
      'BAD_USER_INPUT',
      'Expected a positive decimal amount with up to two fractional digits.',
    );
  }
  const value = new Prisma.Decimal(amount);
  if (value.isZero())
    reject('BAD_USER_INPUT', 'Amount must be greater than zero.');
  return { ids, amount: value };
}
