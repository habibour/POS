# SmartPOS — Makefile
# Run `make help` to see all commands.

FRAPPE_DOCKER_DIR = frappe_docker
SITE             = development.localhost
BACKEND          = $(FRAPPE_DOCKER_DIR)-backend-1

.PHONY: help setup install seed stop test lint frontend

help:
	@echo ""
	@echo "SmartPOS — available commands:"
	@echo "  make setup     Clone frappe_docker, start all services, create site"
	@echo "  make install   Install smart_pos app into the running Frappe site"
	@echo "  make seed      Embed all product items (run after adding products)"
	@echo "  make stop      Stop all Docker services"
	@echo "  make test      Run Python unit tests"
	@echo "  make lint      Lint Python code with ruff"
	@echo "  make frontend  Start React dev server (http://localhost:3000)"
	@echo ""

# ── Environment setup ──────────────────────────────────────────────────────────
setup:
	@if [ ! -d "$(FRAPPE_DOCKER_DIR)" ]; then \
		echo "Cloning frappe_docker..."; \
		git clone https://github.com/frappe/frappe_docker.git $(FRAPPE_DOCKER_DIR); \
	fi
	cp docker/docker-compose.override.yml $(FRAPPE_DOCKER_DIR)/
	cd $(FRAPPE_DOCKER_DIR) && cp example.env .env
	cd $(FRAPPE_DOCKER_DIR) && docker compose -f pwd.yml -f docker-compose.override.yml up -d
	@echo "Waiting 40s for services to start..."
	sleep 40
	$(MAKE) install
	@echo ""
	@echo "✅ Setup complete!"
	@echo "   Frappe:   http://localhost:8080  (admin / admin)"
	@echo "   Frontend: run 'make frontend'"

install:
	docker exec $(BACKEND) bench --site $(SITE) install-app smart_pos
	docker exec $(BACKEND) bench --site $(SITE) migrate

# ── Daily use ──────────────────────────────────────────────────────────────────
seed:
	docker exec $(BACKEND) bench --site $(SITE) execute smart_pos.utils.ai.embed_all_items

stop:
	cd $(FRAPPE_DOCKER_DIR) && docker compose -f pwd.yml -f docker-compose.override.yml down

restart:
	cd $(FRAPPE_DOCKER_DIR) && docker compose -f pwd.yml -f docker-compose.override.yml restart

# ── Development ────────────────────────────────────────────────────────────────
frontend:
	cd frontend && npm install && npm run dev

test:
	python -m pytest smart_pos/tests/ -v

lint:
	ruff check smart_pos/

# ── Frappe shell shortcuts ─────────────────────────────────────────────────────
shell:
	docker exec -it $(BACKEND) bash

bench-console:
	docker exec -it $(BACKEND) bench --site $(SITE) console

set-openai-key:
	@read -p "Enter OpenAI API key: " key; \
	docker exec $(BACKEND) bench --site $(SITE) set-config openai_api_key "$$key"
