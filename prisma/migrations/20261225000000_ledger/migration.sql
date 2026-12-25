-- Explicit ids in the seed bypassed the SERIAL defaults.
SELECT setval(pg_get_serial_sequence('users', 'id'), MAX(id)) FROM users;
SELECT setval(pg_get_serial_sequence('accounts', 'id'), MAX(id)) FROM accounts;
SELECT setval(pg_get_serial_sequence('transactions', 'id'), MAX(id)) FROM transactions;

ALTER TABLE transactions
  ALTER COLUMN amount TYPE numeric(18, 2) USING amount::numeric(18, 2),
  ALTER COLUMN created_at SET DEFAULT clock_timestamp(),
  ADD COLUMN idempotency_key varchar(128),
  ADD CONSTRAINT positive_amount CHECK (amount > 0 AND amount <> 'NaN'::numeric),
  ADD CONSTRAINT distinct_endpoints CHECK (account_from IS DISTINCT FROM account_to),
  DROP CONSTRAINT transactions_account_from_fkey,
  DROP CONSTRAINT transactions_account_to_fkey,
  DROP CONSTRAINT transactions_parent_id_fkey;

-- Deletion must never turn a transfer into an external deposit or withdrawal.
ALTER TABLE transactions
  ADD FOREIGN KEY (account_from) REFERENCES accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD FOREIGN KEY (account_to) REFERENCES accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD FOREIGN KEY (parent_id) REFERENCES transactions(id) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX users_name_key ON users(name);
CREATE UNIQUE INDEX transactions_idempotency_key_key ON transactions(idempotency_key);
CREATE INDEX accounts_user_id_idx ON accounts(user_id);
CREATE INDEX transactions_account_from_created_at_id_idx ON transactions(account_from, created_at DESC, id DESC);
CREATE INDEX transactions_account_to_created_at_id_idx ON transactions(account_to, created_at DESC, id DESC);
CREATE INDEX transactions_parent_id_idx ON transactions(parent_id);

-- One signed leg per affected account. Only the original row is stored.
CREATE VIEW account_entries AS
  SELECT id, account_from AS account_id, account_to AS peer_id,
         -amount AS delta, status, parent_id, created_at
    FROM transactions WHERE account_from IS NOT NULL
  UNION ALL
  SELECT id, account_to, account_from, amount, status, parent_id, created_at
    FROM transactions WHERE account_to IS NOT NULL;

-- Reads and spending checks use the same definition of an open reservation.
CREATE VIEW account_balances AS
  SELECT a.id, a.user_id, a.currency, totals.balance,
         totals.balance - totals.reserved AS available
    FROM accounts a
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(e.delta) FILTER (WHERE e.status = 'COMPLETED'), 0.00) AS balance,
             COALESCE(SUM(-e.delta) FILTER (
               WHERE e.status = 'HELD' AND e.delta < 0
                 AND NOT EXISTS (
                   SELECT 1 FROM transactions child
                    WHERE child.parent_id = e.id AND child.status IN ('COMPLETED', 'FAILED')
                 )
             ), 0.00) AS reserved
        FROM account_entries e WHERE e.account_id = a.id
    ) totals;
