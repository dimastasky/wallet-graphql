-- The normal Postgres entrypoint runs this only on an empty Compose volume.
\getenv app_password WALLET_DB_PASSWORD
CREATE ROLE wallet_app LOGIN PASSWORD :'app_password';
