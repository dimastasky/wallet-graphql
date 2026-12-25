# Deploying the API

The [Helm chart](wallet) runs two copies of the runtime image behind a ClusterIP service. It expects a separately managed PostgreSQL instance and a trusted caller. The chart neither provisions a database nor exposes an ingress.

## Prepare the database

Build the `runtime` and `migrate` targets from the same commit, using your own registry for the runtime image. The migration image includes the Prisma CLI.

```sh
docker build --target runtime -t "$WALLET_IMAGE" .
docker build --target migrate -t wallet-migrate .
```

Pass a short-lived schema owner connection as `DATABASE_URL` to the migration job. Keep it separate from the runtime secret. Provision the login role `wallet_app` via your database administrator.

On **a new, empty database without demo users**, run the following command exactly once before the first deployment. It records the template's fixture migration as applied so that its 70 synthetic transactions are skipped. The normal Compose environment intentionally runs that migration.

```sh
docker run --rm -e DATABASE_URL wallet-migrate \
  ./node_modules/.bin/prisma migrate resolve --applied 20261201132417_data
```

For each release, run one migration job before the rollout. Stop if the job fails. Check backup and restore procedures before migrations on a populated database.

```sh
docker run --rm -e DATABASE_URL wallet-migrate
docker run --rm -e DATABASE_URL wallet-migrate \
  ./node_modules/.bin/prisma db execute --file docker/grants.sql
```

## Roll out the application

Use your secret manager to provide a Kubernetes Secret named `wallet-runtime` with `DATABASE_URL` for the application role and a strong `WALLET_API_KEY`. Publish the image named by `WALLET_IMAGE` to a registry reachable from the cluster. Prefer a digest or an immutable release tag.

```sh
helm lint deploy/wallet
helm template verify deploy/wallet --set-string image="$WALLET_IMAGE"
helm upgrade --install api deploy/wallet --set-string image="$WALLET_IMAGE" --atomic --wait
```

The service is `api-wallet:80`. Route traffic through a gateway that terminates TLS, authenticates the user, authorizes the specific account and rate-limits requests. The bearer key authenticates a trusted service with access to the entire ledger. Never distribute it to end users. Network policy should restrict access to that service. Configure encrypted database connections, backups, certificate rotation and monitoring for the target environment.

Database connection capacity must cover 10 connections per replica, including the additional pod during a rolling update. Monitor lock waits and query duration on busy accounts. The liveness probe checks only the process. The readiness probe also checks database access to the balance view.

## GitLab CI

[The verification pipeline](../.gitlab-ci.yml) runs the same isolated two-replica tests as `make test` and checks the chart. The Docker job requires a dedicated GitLab runner configured for Docker-in-Docker with TLS, a shared `/certs/client` volume and a project directory visible to the Docker service for the read-only configuration mounts. The pipeline has no deployment or registry credentials and performs no releases.
