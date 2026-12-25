# Развёртывание в Kubernetes

[Helm-чарт](wallet) запускает две реплики API и внутренний сервис `api-wallet:80`. PostgreSQL разворачивается отдельно.

## Сборка

Задайте в `WALLET_IMAGE` адрес образа с тегом версии. Соберите оба образа из одного коммита и опубликуйте образ приложения в реестре кластера.

```sh
docker build --target runtime -t "$WALLET_IMAGE" .
docker build --target migrate -t wallet-migrate .
```

## База данных

Создайте роль `wallet_app` с правом входа. Для миграций укажите в `DATABASE_URL` подключение владельца схемы.

Только при первом запуске **на пустой базе без тестовых данных** отметьте миграцию с примерами как выполненную.

```sh
docker run --rm -e DATABASE_URL wallet-migrate \
  ./node_modules/.bin/prisma migrate resolve --applied 20261201132417_data
```

Перед каждым обновлением примените миграции и выдайте права приложению.

```sh
docker run --rm -e DATABASE_URL wallet-migrate
docker run --rm -e DATABASE_URL wallet-migrate \
  ./node_modules/.bin/prisma db execute --file docker/grants.sql
```

## Запуск API

В секрете Kubernetes `wallet-runtime` задайте `DATABASE_URL` для роли `wallet_app` и служебный ключ `WALLET_API_KEY`. Ключ даёт доступ ко всем счетам. Внешние запросы направляйте через шлюз с TLS и проверкой прав пользователя на счёт.

```sh
helm lint deploy/wallet
helm template verify deploy/wallet --set-string image="$WALLET_IMAGE"
helm upgrade --install api deploy/wallet --set-string image="$WALLET_IMAGE" --atomic --wait
```

## Проверки

- `/health/live` проверяет работу приложения, `/health/ready` — также доступ к базе.
- [GitLab CI](../.gitlab-ci.yml) проверяет чарт и запускает тесты на двух репликах. Для Docker нужен выделенный исполнитель с Docker-in-Docker, TLS, общим томом `/certs/client` и доступом к каталогу проекта.
