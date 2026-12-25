import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { reject } from './operation.js';
import type { walletSelection } from './selection.js';
import type {
  Account,
  MonthlyStats,
  Transaction,
  User,
  UserArgs,
} from './wallet.types.js';

type Reader = Prisma.TransactionClient;
type Selection = ReturnType<typeof walletSelection>;

@Injectable()
export class WalletService {
  constructor(private readonly db: PrismaService) {}

  async user(args: UserArgs, selection: Selection): Promise<User | null> {
    const { name, transactionLimit, transactionOffset } = args;
    if (!name.trim() || name.length > 200)
      reject('BAD_USER_INPUT', 'Invalid user name.');
    if (
      transactionLimit < 1 ||
      transactionLimit > 100 ||
      transactionOffset < 0
    ) {
      reject(
        'BAD_USER_INPUT',
        'Use a transaction limit of 1–100 and a non-negative offset.',
      );
    }

    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({ where: { name } });
        if (!user) return null;
        const accounts = selection.accounts
          ? await this.accounts(tx, user.id)
          : [];
        if (selection.transactions && accounts.length) {
          await this.loadHistory(
            tx,
            user.id,
            accounts,
            transactionLimit,
            transactionOffset,
          );
        }
        const monthlyStats = selection.monthlyStats
          ? await this.months(tx, user.id)
          : [];
        return { name: user.name, accounts, monthlyStats };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async accounts(tx: Reader, userId: number): Promise<Account[]> {
    const rows = await tx.$queryRaw<Omit<Account, 'transactions'>[]>`
      SELECT id, currency, balance::text, available::text
      FROM account_balances WHERE user_id = ${userId} ORDER BY id
    `;
    return rows.map((row) => ({ ...row, transactions: [] }));
  }

  private async loadHistory(
    tx: Reader,
    userId: number,
    accounts: Account[],
    limit: number,
    offset: number,
  ) {
    // Limit each account independently, in one round trip.
    const rows = await tx.$queryRaw<(Transaction & { accountId: number })[]>`
      SELECT a.id AS "accountId", t.id, t.amount::text, t.status::text,
             t.account_from AS "accountFromId", t.account_to AS "accountToId",
             t.parent_id AS "parentId", t.created_at AS "createdAt"
      FROM accounts a
      CROSS JOIN LATERAL (
        SELECT id, amount, status, account_from, account_to, parent_id, created_at
        FROM transactions
        WHERE account_from = a.id OR account_to = a.id
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      ) t
      WHERE a.user_id = ${userId}
      ORDER BY a.id, t.created_at DESC, t.id DESC
    `;
    const byId = new Map(accounts.map((a) => [a.id, a.transactions]));
    for (const { accountId, ...entry } of rows) {
      byId.get(accountId)?.push(entry);
    }
  }

  private months(tx: Reader, userId: number) {
    return tx.$queryRaw<MonthlyStats[]>`
      SELECT to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, a.currency,
             COALESCE(SUM(e.delta) FILTER (WHERE e.delta > 0), 0.00)::text AS income,
             COALESCE(SUM(-e.delta) FILTER (WHERE e.delta < 0), 0.00)::text AS expense,
             COUNT(*)::int AS count
      FROM accounts a
      JOIN account_entries e ON e.account_id = a.id
      LEFT JOIN accounts peer ON peer.id = e.peer_id
      WHERE a.user_id = ${userId} AND e.status = 'COMPLETED'
        AND peer.user_id IS DISTINCT FROM a.user_id
      GROUP BY month, a.currency
      ORDER BY month, a.currency
    `;
  }
}
