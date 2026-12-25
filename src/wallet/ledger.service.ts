import { Injectable } from '@nestjs/common';
import { Prisma, type Transaction } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Operation, reject, validateOperation } from './operation.js';

function receipt(row: Transaction) {
  return {
    id: row.id,
    accountFromId: row.accountFromId,
    accountToId: row.accountToId,
    amount: row.amount.toFixed(2),
    status: row.status,
    parentId: row.parentId,
    createdAt: row.createdAt,
  };
}

function keyConflict(): never {
  reject(
    'IDEMPOTENCY_CONFLICT',
    'This key was used for a different operation.',
  );
}

@Injectable()
export class LedgerService {
  constructor(private readonly db: PrismaService) {}

  private async lockAccounts(tx: Prisma.TransactionClient, ids: number[]) {
    // Both A -> B and B -> A acquire the lower ID first.
    const accounts = await tx.$queryRaw<{ id: number; currency: string }[]>`
      SELECT id, currency FROM accounts
      WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE
    `;
    if (accounts.length !== ids.length) {
      reject('ACCOUNT_NOT_FOUND', 'Account not found.');
    }
    return accounts;
  }

  private async checkFunds(
    tx: Prisma.TransactionClient,
    accountId: number,
    amount: Prisma.Decimal,
  ) {
    // A separate READ COMMITTED statement sees the previous lock owner's commit.
    const [source] = await tx.$queryRaw<{ available: Prisma.Decimal }[]>`
      SELECT available FROM account_balances WHERE id = ${accountId}
    `;
    if (source.available.lessThan(amount)) {
      reject('INSUFFICIENT_FUNDS', 'Insufficient available funds.');
    }
  }

  async post(operation: Operation) {
    const { accountFromId, accountToId, idempotencyKey } = operation;
    const { ids, amount } = validateOperation(operation);

    try {
      return await this.db.$transaction(
        async (tx) => {
          const accounts = await this.lockAccounts(tx, ids);
          const prior = await tx.transaction.findUnique({
            where: { idempotencyKey },
          });
          if (prior) {
            if (
              prior.accountFromId !== accountFromId ||
              prior.accountToId !== accountToId ||
              !prior.amount.equals(amount)
            ) {
              keyConflict();
            }
            return receipt(prior);
          }

          if (
            accounts.length === 2 &&
            accounts[0].currency !== accounts[1].currency
          ) {
            reject('CURRENCY_MISMATCH', 'Transfers require the same currency.');
          }

          if (accountFromId !== null) {
            await this.checkFunds(tx, accountFromId, amount);
          }

          return receipt(
            await tx.transaction.create({
              data: {
                accountFromId,
                accountToId,
                amount,
                idempotencyKey,
                status: 'COMPLETED',
              },
            }),
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      // Disjoint accounts can race for a key without sharing an account lock.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        keyConflict();
      }
      throw error;
    }
  }
}
