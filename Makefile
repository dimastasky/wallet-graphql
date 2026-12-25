.PHONY: up down logs test

up:
	docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs -f

test:
	sh tests/integration.sh
