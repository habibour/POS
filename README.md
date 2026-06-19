# SmartPOS

> AI-powered Point of Sale system built on the Frappe Framework

![CI](https://github.com/habibour/POS/actions/workflows/ci.yml/badge.svg)

A retail POS system with product catalog management, variant/stock tracking,
coupons, order history with returns, and a set of AI-assisted tools for
catalog entry, sales analysis, and cross-selling — all built on Frappe with a
standalone React frontend.

## Features

**Core POS**
- Product catalog with category filters, search, and stock management
- Variant support (size/color) with per-SKU stock tracking
- Cart + checkout flow with coupon codes (percentage or flat discount)
- Order history with pagination, order detail view, and cancel/return
  (automatically restores stock)
- Sales dashboard with daily KPIs and top-selling items

**AI-assisted (powered by OpenAI)**
- **Semantic product search** — type "লাল শার্ট" or "red cotton" and find
  products by meaning, not just keyword match
- **Product Description Generator** — type a product name, get an
  AI-written description, category suggestion, and search tags
- **Cross-Sell Engine** — at checkout, surfaces a natural suggestion based on
  what's historically bought alongside the items in the cart
- **Demand forecasting** — reorder recommendations based on recent sales
  velocity per item
- **Natural language sales insights** — ask "What sold most today?" and get
  a real answer generated from the day's order data

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python · Frappe Framework |
| Database | MariaDB (MySQL-compatible) |
| Cache / Queue | Redis |
| AI | OpenAI `text-embedding-3-small` · `gpt-4o-mini` |
| Frontend | React 18 · Vite · Bootstrap 5 |
| DevOps | Docker Compose · GitHub Actions CI |

## Quick Start

**Prerequisites:** Docker Desktop, Node 20+, Python 3.11+, Git

```bash
git clone https://github.com/habibour/POS.git
cd POS

# Start everything (Frappe + MariaDB + Redis), install the app
make setup

# Set your OpenAI key (stored in Frappe site config, not .env)
make set-openai-key

# Start the React frontend
make frontend
```

Open http://localhost:8080 (Frappe desk) and http://localhost:3000 (POS UI).

Default Frappe login: `Administrator` / `admin`

> The quick-start compose file creates a site named `frontend`. If you run
> bench commands manually, use `bench --site frontend ...` rather than
> `development.localhost`.

### Frontend environment

Create `frontend/.env` (not committed) with:

```
VITE_FRAPPE_URL=http://localhost:8080
VITE_API_KEY=<frappe api key>
VITE_API_SECRET=<frappe api secret>
```

Generate API keys from Frappe Desk: **Settings → Users → [your user] → API
Access → Generate Keys.**

## Project Structure

```
POS/
├── smart_pos/                  # Frappe app (backend)
│   └── smart_pos/
│       ├── hooks.py             # App metadata + event hooks
│       ├── api.py               # REST endpoints (@frappe.whitelist)
│       ├── utils/ai.py          # OpenAI embeddings + cosine similarity
│       ├── tasks/stock_alerts.py# Daily low-stock scheduler task
│       └── smart_pos/
│           └── doctype/         # DocType definitions + controllers
│               ├── pos_item/
│               ├── pos_item_variant/
│               ├── pos_customer/
│               ├── pos_coupon/
│               ├── pos_order/
│               └── pos_order_item/
├── smart_pos/tests/             # Pure Python unit tests (no Frappe/DB needed)
├── frontend/                    # React + Vite UI
│   └── src/
│       ├── api/frappe.js        # API client (single adapter to Frappe)
│       ├── components/          # ProductCard, Cart, Navbar, AIChat, ...
│       └── pages/                # Checkout, Dashboard, Orders
├── docker/                      # Docker Compose override for frappe_docker
├── .github/workflows/           # GitHub Actions CI
└── Makefile                     # All dev commands
```

## API Endpoints

All endpoints: `POST /api/method/smart_pos.api.<name>`
Auth: `Authorization: token <api_key>:<api_secret>`

| Endpoint | Description |
|---|---|
| `get_items` | List products, optional category/text filter |
| `get_categories` | Distinct product categories |
| `semantic_search` | AI-powered product search by meaning |
| `generate_item_description` | AI-generated description/category/tags from a product name |
| `create_item` | Create a new POS Item |
| `get_item_variants` | Size/color variants for a variant-enabled item |
| `validate_coupon` | Validate a coupon code against an order total |
| `cross_sell_suggestions` | AI suggestion based on cart + order history |
| `create_order` | Create and submit a POS order |
| `get_orders` | Paginated order history |
| `get_order_detail` | Full order detail including line items |
| `cancel_order` | Cancel a submitted order and restore stock |
| `get_or_create_customer` | Look up or create a customer by name |
| `predict_reorder` | AI demand forecast for one item |
| `sales_insight` | Natural language Q&A about a day's sales |
| `daily_summary` | Aggregated sales KPIs for a date |

## Running Tests

```bash
make test
# or
python -m pytest smart_pos/tests/ -v
```

Tests cover pure business logic (coupon discount math, stock aggregation,
order totals, cosine similarity) with no Frappe runtime or database required.

## CI/CD

GitHub Actions runs on every push:
1. **Lint** — `ruff check smart_pos/`
2. **Unit tests** — `pytest smart_pos/tests/`
3. **Frontend build** — `npm run build`
4. **Docker validate** — compose config check

## Security

- All API endpoints require authentication (`allow_guest=False`)
- No raw string interpolation in SQL — parameterized queries via
  `frappe.db.sql(query, {params})`
- OpenAI key stored in Frappe site config, never in code or `.env`
- Stock validation happens on order submission (`before_submit`), not on
  draft creation, so drafts can be created even when stock is uncertain
- Coupon codes are normalized (`.upper()`) on save and lookup

## License

MIT
