#!/bin/sh
set -eu

# Isolate even the seed data and published port from the developer's stack.
export WALLET_PORT=0 WALLET_API_KEY=local-integration-key
project="wallet-test-$$"
compose() {
  docker compose -p "$project" -f docker-compose.yml -f tests/compose.yml "$@"
}
cleanup() {
  compose down --volumes --remove-orphans --rmi local
}
trap cleanup EXIT
compose build runner
compose up --build --wait nginx || { compose logs; exit 1; }
compose run --rm --no-deps runner
