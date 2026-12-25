# Wallet design decisions

## Money

[The ledger migration](prisma/migrations/20261225000000_ledger/migration.sql) converts the seeded amounts to PostgreSQL `numeric(18,2)`. [Writes](src/wallet/operation.ts) validate a positive decimal string before constructing a Prisma Decimal. PostgreSQL rejects non-positive values and NaN. The string contract preserves trailing zeroes and keeps cents intact when the value exceeds JavaScript's safe integer range.

For example, the two small deposits on Alice's account 101 add up to `"0.30"`. Summing the corresponding binary floats in JavaScript yields `0.30000000000000004`. Rounding only the final response could still make the spending check depend on that error. The two-digit scale is appropriate for the three seeded currencies. Supporting currencies with different minor units would require a currency-specific input rule and a revised storage scale.

## Primary keys and seed data

The two original migrations are unchanged. They load explicit IDs, which leave PostgreSQL's `SERIAL` sequences at their initial values. The first generated transaction ID would have collided with ID 1. The next migration calls `setval` for users, accounts and transactions, so the first new transaction after the seed is 71. A unique name index gives a deterministic exact lookup for `Alice`, `alice` and `Alice Jr`. Account IDs remain necessary because Alice has two USD accounts.

## Balance and available funds

The source of truth is the transaction table. One row represents one operation, with a nullable external endpoint. The `account_entries` view projects a negative movement for the source and a positive one for the destination. A transfer has two legs and one transaction ID.

- `balance` sums completed movements. Failed operations and holds have no posted effect.
- `available` subtracts only outgoing holds without a completed or failed direct child. An incoming reservation cannot be spent.
- A terminal child closes the whole hold. Hold 23 reserved 80.00. Transaction 24 captured 64.50 and released the remaining 15.50. Failed child 26 released hold 25. On account 101, hold 22 for 300.00 remains open, giving 5,723.68 booked and 5,423.68 available.
- A completed parent stays posted when a refund arrives. Each completed refund is another movement. This preserves partial refunds and later chargebacks without walking or cancelling the whole parent chain.

The [balance view](prisma/migrations/20261225000000_ledger/migration.sql) serves both the wallet query and the check before spending. There is no per-process balance cache to invalidate on the other replica.

## Monthly statistics

[The stats query](src/wallet/wallet.service.ts) reports gross external cash flow for each UTC calendar month and currency. It excludes transfers between accounts owned by the same user and counts each remaining completed transaction once. An external credit is income. An external debit is a positive expense. A refund or chargeback is recognized in the month it posts. Bob's transactions 52 and 53 therefore yield 400.00 of income, 400.00 of expense and a count of two in April.

The timestamp of transaction 11 falls in February UTC. Transaction 21 also belongs to February UTC despite its March local date. Months with no qualifying movements produce no row. A currency is never added to another currency without an exchange rate. The requested selection omits the optional `currency` field, so the same month can appear more than once. For Alice in February the EUR row precedes USD. The FX desk is a separate owner in the seed. The API rejects new transfers between different currencies.

## Mutations and concurrency

[LedgerService](src/wallet/ledger.service.ts) runs each operation in a PostgreSQL `READ COMMITTED` transaction. All writers lock the affected account rows with `FOR UPDATE` in ascending ID order. Opposite transfers acquire the same locks in the same order. The available-funds read is a **separate statement after locking**, so it sees any write committed by the previous lock holder. A transfer inserts a single row. Failure rolls back the operation as a unit.

A unique idempotency key is stored with each successful write. A matching retry returns the committed receipt before rechecking funds. A different amount or pair of endpoints with that key is a conflict. The unique constraint also covers two otherwise independent operations racing for the same key. Rejected requests create no row. A timeout after commit is safe to retry with the same key.

This invariant depends on **every writer** taking these locks. Restrict database credentials to the wallet service and apply the same protocol to future capture, release and refund operations. A process-local queue cannot coordinate two replicas.

## Nested GraphQL data

[Selection handling](src/wallet/selection.ts) uses GraphQL's field collector for aliases, fragments and conditional directives. [WalletService](src/wallet/wallet.service.ts) reads one repeatable snapshot per user. Query counts below exclude transaction-control statements.

| Requested fields | SQL statements |
| --- | --- |
| User name only | 1 exact user lookup |
| User, accounts with totals and monthly stats | 3, adding the balance view and the grouped stats query |
| Full README selection | 4, adding one lateral history query for all accounts |

The statement count is independent of the number of accounts. The history page is bounded per account, with a deterministic timestamp and ID order. Paging does not truncate aggregates. Offset pages can shift if new transactions arrive between requests. A timestamp and ID cursor would be preferable for deep history. Balance aggregation still scans the relevant ledger entries. If profiling shows that hot accounts hold locks too long, a transactionally updated balance projection with reconciliation would reduce that cost.

## Database initialization

[Compose](docker-compose.yml) waits for PostgreSQL, runs one migration container to completion, then starts the two replicas and nginx. The migration history prevents replaying the seed on restart. The migrator uses the owner connection and grants the runtime role read access, transaction insertion, sequence use and the column privilege required for row locks. The application cannot update or delete existing transactions. `make down` retains data.

For a new deployment outside the demo, [the release procedure](deploy/README.md) skips the fixture migration on a fresh database and runs migrations once before rollout. The Kubernetes deployment consumes the already migrated schema. Local service authentication is optional on loopback. A deployment needs a trusted, authorized caller and an external secret.

## Docker image and startup

The [multi-stage Dockerfile](Dockerfile) separates the Prisma CLI, build, tests and runtime. The runtime contains Node.js, production dependencies, the package manifest and compiled output including the generated Prisma client. It runs as UID 1000 with a read-only filesystem in Compose and Kubernetes. Pinned multi-platform image digests and `npm ci` keep builds reproducible. The lockfile includes compatibility overrides for GraphQL Tools and two Prisma CLI dependencies. Recheck those when upgrading the direct dependencies.

The local Linux ARM64 runtime image measured about 276 MB uncompressed. The two containers logged their listening URLs 1–2 seconds after container start with images already built. That measurement excludes building, database initialization and probe intervals.

## Template conventions

The project retains NestJS code-first GraphQL, strict TypeScript, Prisma migrations, English documentation, shutdown hooks and a separate test directory. A single stateless API handles the ledger and statistics. The operations share one database and need no transport or distributed read coordination. PostgreSQL handles exact arithmetic, aggregation and locking. The generated client is built from the locked toolchain. Node's built-in test runner covers validation, field selection and live HTTP calls through nginx.

## What I delegated

Verification used the [HTTP test suite](tests/wallet.e2e.mjs) against both running replicas. It replayed the exact README selections before issuing any writes. Twelve requests with the same key produced one deposit. With 1.00 available, exactly ten of 24 concurrent withdrawals of 0.10 succeeded. A separate test submitted two different deposits on unrelated accounts under one key and checked that only one was posted.

<!-- OWNER: what you wrote or decided yourself, what you delegated to a
tool, and how you checked the result -->
