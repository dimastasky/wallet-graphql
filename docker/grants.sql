GRANT USAGE ON SCHEMA public TO wallet_app;
GRANT SELECT ON users, accounts, transactions, account_entries, account_balances TO wallet_app;
GRANT INSERT ON transactions TO wallet_app;
GRANT USAGE ON SEQUENCE transactions_id_seq TO wallet_app;
-- PostgreSQL requires UPDATE on at least one column for SELECT FOR UPDATE.
GRANT UPDATE (id) ON accounts TO wallet_app;
