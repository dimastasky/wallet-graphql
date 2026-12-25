# Wallet GraphQL API

A multi-currency ledger built with TypeScript, NestJS, Apollo, Prisma and PostgreSQL. Two stateless API replicas share one database behind nginx. See [DECISIONS.md](DECISIONS.md) for the accounting rules, concurrency model and deployment trade-offs.

## Run locally

Clone with a Git client that supports SHA-256 repositories. The local stack requires Docker with Compose v2. No host Node.js installation or environment file is required.

```sh
make up                         # or docker compose up --build
docker compose ps -a            # two healthy apps, migrate exited with code 0
curl -fsS http://127.0.0.1:3000/health/ready
make test                       # isolated database, independent of the running stack
make down                       # retains the PostgreSQL volume
```

The first start runs the original seed migrations. Later starts keep the ledger. Set `WALLET_PORT` to change the loopback port. To enable service authentication locally, set `WALLET_API_KEY` in `.env` and send `Authorization: Bearer <key>` on every GraphQL request. The Compose defaults are for a local demo with synthetic data. Use a trusted gateway with user authorization and TLS for external traffic.

## Read a wallet

```sh
curl -fsS http://127.0.0.1:3000/graphql \
  -H 'Content-Type: application/json' \
  --data '{"query":"{ user(name: \"Alice\") { accounts { id currency balance available } } }"}'
```

The complete query used for the [recorded responses](#recorded-responses) is shown below. Only the name changes for Bob and Charlie.

```graphql
query {
  user(name: "Alice") {
    name
    accounts {
      currency
      balance
      available
      transactions { amount createdAt }
    }
    monthlyStats {
      month
      income
      expense
      count
    }
  }
}
```

- Names match exactly. An unknown name returns `user: null`. A user with no accounts has empty lists.
- Request `accounts { id }` to distinguish accounts in the same currency. Account order is ascending by ID.
- All monetary values are decimal strings. The ledger stores a positive amount. Request `accountFromId`, `accountToId`, `status`, `parentId` and `id` to see direction, reservations and reversals. History includes all statuses, newest first. `user(name: "Alice", transactionLimit: 20, transactionOffset: 0)` pages each account independently. The default and maximum page size are 100. Totals always use the full ledger.
- Each stats row covers one UTC month and currency, ordered by month then currency. **Include `currency` in `monthlyStats`** to label months with more than one row. The original query omits this field.
- `balance` includes all completed movements. `available` deducts open outgoing holds. For example, Alice can spend 5,423.68 USD of the 5,723.68 USD on account 101.

## Post a transaction

Send each operation to `POST /graphql`. Supply a new idempotency key for each logical operation. Retry with the same key and payload to retrieve the original receipt. The following examples run independently on the initial balances.

```graphql
mutation Deposit {
  deposit(accountId: 101, amount: "12.34", idempotencyKey: "demo-deposit-1") {
    id amount status createdAt
  }
}

mutation Withdraw {
  withdraw(accountId: 101, amount: "2.50", idempotencyKey: "demo-withdraw-1") {
    id amount status createdAt
  }
}

mutation Transfer {
  transfer(
    fromAccountId: 101
    toAccountId: 201
    amount: "10.00"
    idempotencyKey: "demo-transfer-1"
  ) {
    id accountFromId accountToId amount status createdAt
  }
}
```

Amounts accept one to sixteen integer digits and up to two fractional digits, with no sign, leading zeroes or exponent. Keys accept 1–128 ASCII letters, digits and `._:-`. Check the GraphQL `errors` array even on HTTP 200.

| `errors[].extensions.code` | Action |
| --- | --- |
| `BAD_USER_INPUT` | Check the amount, IDs, key or page parameters. |
| `ACCOUNT_NOT_FOUND` | Select an existing account. |
| `CURRENCY_MISMATCH` | Choose two accounts with the same currency. |
| `INSUFFICIENT_FUNDS` | Check the source account's available funds. |
| `IDEMPOTENCY_CONFLICT` | Resolve the mismatch with the original operation before retrying. |

## Verification

`make test` runs lint, unit tests and HTTP tests against a fresh two-replica Compose project. It checks the three JSON responses below, UTC boundaries, reserves, exact money, authentication, retries, simultaneous withdrawals and transfers in opposite directions. It removes only the test project's containers and volume on exit. The `X-Wallet-Replica` response header identifies each process during the concurrency tests.

For local development with Node.js 24, run `npm ci`, `npm test` and `npm run lint`. The build generates the Prisma client. The runtime image starts with `node dist/main.js` and requires `DATABASE_URL` and a service key outside local demo mode.

The [deployment guide](deploy/README.md) covers a database without sample data, the optional Helm chart and the GitLab CI runner settings.

## Recorded responses

These are the complete HTTP response bodies for the original selection on a freshly migrated database. The test suite compares the parsed JSON with live responses before any writes.

<details>
<summary>Alice</summary>

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68",
          "transactions": [
            {
              "amount": "9.97",
              "createdAt": "2026-12-01T08:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-03-12T09:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "25.00",
              "createdAt": "2026-03-09T10:00:00.000Z"
            },
            {
              "amount": "25.00",
              "createdAt": "2026-03-08T10:00:00.000Z"
            },
            {
              "amount": "64.50",
              "createdAt": "2026-03-07T10:00:00.000Z"
            },
            {
              "amount": "80.00",
              "createdAt": "2026-03-06T10:00:00.000Z"
            },
            {
              "amount": "300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "100.00",
              "createdAt": "2026-02-28T22:00:00.000Z"
            },
            {
              "amount": "1100.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-12T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-11T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-10T10:00:00.000Z"
            },
            {
              "amount": "49.99",
              "createdAt": "2026-02-03T11:00:00.000Z"
            },
            {
              "amount": "12.34",
              "createdAt": "2026-02-01T04:30:00.000Z"
            },
            {
              "amount": "0.30",
              "createdAt": "2026-02-01T00:00:00.000Z"
            },
            {
              "amount": "20.00",
              "createdAt": "2026-01-31T23:59:59.999Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-01-25T11:00:00.000Z"
            },
            {
              "amount": "199.99",
              "createdAt": "2026-01-20T14:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "45.67",
              "createdAt": "2026-01-06T03:00:00.000Z"
            },
            {
              "amount": "45.67",
              "createdAt": "2026-01-05T18:00:00.000Z"
            },
            {
              "amount": "0.20",
              "createdAt": "2026-01-02T10:05:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-01-02T10:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2025-12-15T09:00:00.000Z"
            }
          ]
        },
        {
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23",
          "transactions": [
            {
              "amount": "200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "1.23",
              "createdAt": "2026-02-01T00:00:01.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62",
          "transactions": [
            {
              "amount": "500.00",
              "createdAt": "2026-04-02T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-24T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-23T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-22T10:00:00.000Z"
            },
            {
              "amount": "1012.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2025-12",
          "income": "2500.10",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-01",
          "income": "2550.40",
          "expense": "265.66",
          "count": 7
        },
        {
          "month": "2026-02",
          "income": "1012.00",
          "expense": "59.97",
          "count": 4
        },
        {
          "month": "2026-02",
          "income": "226.77",
          "expense": "1212.33",
          "count": 10
        },
        {
          "month": "2026-03",
          "income": "20.69",
          "expense": "0.10",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "2500.10",
          "expense": "64.50",
          "count": 2
        },
        {
          "month": "2026-12",
          "income": "0.00",
          "expense": "9.97",
          "count": 1
        }
      ]
    }
  }
}
```

</details>

<details>
<summary>Bob</summary>

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57",
          "transactions": [
            {
              "amount": "400.00",
              "createdAt": "2026-04-20T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-04-05T10:00:00.000Z"
            },
            {
              "amount": "10.00",
              "createdAt": "2026-03-19T10:00:00.000Z"
            },
            {
              "amount": "60.00",
              "createdAt": "2026-03-18T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-17T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-16T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-15T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "88.88",
              "createdAt": "2026-03-01T07:59:59.999Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "1800.00",
              "createdAt": "2026-01-15T09:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40",
          "transactions": [
            {
              "amount": "0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "460.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67",
          "transactions": [
            {
              "amount": "100.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1800.00",
          "expense": "250.00",
          "count": 2
        },
        {
          "month": "2026-02",
          "income": "460.00",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-02",
          "income": "125.00",
          "expense": "575.25",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "0.10",
          "expense": "0.70",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "10.00",
          "expense": "489.18",
          "count": 6
        },
        {
          "month": "2026-04",
          "income": "400.00",
          "expense": "400.00",
          "count": 2
        }
      ]
    }
  }
}
```

</details>

<details>
<summary>Charlie</summary>

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23",
          "transactions": [
            {
              "amount": "5000.00",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-02-06T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-02-05T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "77.77",
              "createdAt": "2026-01-22T10:00:00.000Z"
            },
            {
              "amount": "250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-01-01T01:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": [
            {
              "amount": "300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "300.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1250.00",
          "expense": "77.77",
          "count": 3
        },
        {
          "month": "2026-02",
          "income": "0.00",
          "expense": "245.00",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "120.00",
          "expense": "0.00",
          "count": 1
        }
      ]
    }
  }
}
```

</details>
