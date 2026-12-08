# Meridian Supply

A complete small-shop e-commerce store with an admin panel: catalogue, bag and
checkout, Stripe payments, inventory management, order tracking and role-based
access. Built as a single Cloudflare Worker serving a React app, with data in D1
and Sign in with Freebuff for accounts.

**Live store:** https://meridian-supply-rky1on.freebuff.site
**Admin:** https://meridian-supply-rky1on.freebuff.site/admin

![Storefront](public/images/hero.jpg)

## Features

**Shop**

- Eight seeded products across six categories, with generated product photography
- Search, category filters and price/name sorting
- Product pages with live stock counts, quantity limits and low-stock badges
- Bag drawer persisted in `localStorage`, with per-line quantity editing
- Delivery form with server-side validation, flat $8 shipping and free delivery
  over $150
- Demo checkout out of the box; Stripe Checkout when keys are configured
- Order history and an order page with a payment → packed → shipped → delivered
  timeline, delivery address and cancellation of unpaid orders

**Admin**

- Revenue, order count, average order value, units sold, best sellers,
  low-stock alerts and recent orders
- Product create, edit and archive, including price, category, image and stock
- Stock adjustments with a reason, plus an append-only inventory movement log
- Order fulfilment with enforced state transitions, customer-visible notes and
  automatic restocking on cancellation
- Customer list with order counts and spend, and make-admin / remove-admin
  controls
- Role checks on every admin request, re-read from the database rather than the
  session

## Stack

| Layer | Technology |
| --- | --- |
| Front end | React 19, TypeScript, Vite |
| API | Hono on Cloudflare Workers |
| Database | Cloudflare D1 (SQLite) |
| Auth | Sign in with Freebuff (`@freebuff/auth`, OIDC) |
| Payments | Stripe Checkout via the REST API plus a signed webhook |
| Hosting | Freebuff Sites (preview and production environments) |
| Tests | `bun:test` against a real local D1 database via Miniflare |

## Architecture

```
Browser (React SPA)
  │  fetch /api/*            same-origin only for writes
  ▼
Cloudflare Worker (Hono)
  ├── @freebuff/auth wrap   OIDC sign-in, sessions, refreshed cookies
  ├── /api/products         public catalogue
  ├── /api/orders /checkout authenticated customer routes
  ├── /api/admin/*          admin routes, role checked per request
  └── /api/stripe/webhook   signature-verified Stripe events
        │
        └── D1: users, products, orders, order_items, order_events,
                 inventory_movements
```

Prices and stock are never trusted from the client: checkout reloads every
product, recomputes totals from the database, and reserves stock with a
conditional `UPDATE ... WHERE stock >= ?` so concurrent buyers cannot oversell.
The Stripe webhook verifies the `stripe-signature` HMAC and timestamp before it
marks an order paid.

## Getting started

```sh
npm install
npm run dev        # Vite + the Worker + local D1 on http://localhost:5173
npm run typecheck  # client and worker TypeScript
bun test           # API, stock and role tests against Miniflare D1
npm run build      # production Worker and assets in dist/
```

The dev server creates its local D1 schema and seeds the catalogue on first
request. On a loopback origin with no auth configuration, one clearly labelled
local preview identity is used so the shop and admin panel work immediately. It
becomes the owner (admin) account. That fallback never applies to a hosted
origin.

## Environment variables

Copy `.env.example` to `.env` for local development only; never commit `.env`.

| Variable | Where | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Sites → Secrets | Enables Stripe Checkout. Without it the store runs in demo mode. |
| `STRIPE_WEBHOOK_SECRET` | Sites → Secrets | Verifies `/api/stripe/webhook` signatures. |
| `ADMIN_EMAILS` | Sites → Secrets | Optional comma-separated emails forced to admin on sign-in. |
| `LOCAL_PREVIEW_HOST` | local `.env` only | Dev preview hostname(s) allowed to use the local identity. |
| `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER`, `APP_ORIGIN` | injected by Sites | Sign in with Freebuff and the canonical origin. |

## Payments

1. In Stripe → Developers → API keys, copy the secret key.
2. Add a webhook to `https://<your-domain>/api/stripe/webhook` for
   `checkout.session.completed` and `checkout.session.expired`; copy its signing
   secret.
3. Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Sites → Secrets for both
   preview and production, then redeploy.

Orders are recorded as `pending` with stock reserved before the customer leaves
for Stripe. `checkout.session.completed` marks the order paid and adds a timeline
event; an expired or failed session cancels the order and returns the stock. With
no key present, checkout marks the order `demo`/`paid` and says so in the UI, so
the whole flow can be reviewed without a Stripe account.

## Access control

- The first account to sign in becomes the owner (admin); later accounts are
  customers.
- `ADMIN_EMAILS` promotes specific emails on every sign-in.
- Admins can promote or demote customers, but cannot remove their own admin
  access.
- Every `/api/admin/*` request checks the database role, rejects foreign-origin
  mutations, and returns `Cache-Control: private, no-store`.
- Customers can only read their own orders; another customer's order id returns
  `404`.

## API

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/api/products` | public |
| `GET` | `/api/products/:slug` | public |
| `GET` | `/api/session` | public (returns user, role, payment mode) |
| `POST` | `/api/checkout` | signed in + same origin |
| `GET` | `/api/orders` | signed in, own orders |
| `GET` | `/api/orders/:id` | signed in, own order |
| `POST` | `/api/orders/:id/cancel` | signed in, own unpaid order |
| `GET` | `/api/admin/stats` | admin |
| `GET/POST/PATCH/DELETE` | `/api/admin/products[/:id]` | admin |
| `POST` | `/api/admin/products/:id/stock` | admin |
| `GET` | `/api/admin/orders`, `PATCH /api/admin/orders/:id/status` | admin |
| `GET` | `/api/admin/customers`, `PATCH /api/admin/customers/:sub/role` | admin |
| `GET` | `/api/admin/inventory` | admin |
| `POST` | `/api/stripe/webhook` | Stripe signature |

## Project structure

```
src/
  client/
    App.tsx              routing, session and cart wiring
    components.tsx       header, footer, bag drawer, product card
    lib.ts               API helper, money/date formatting, cart and routes
    pages/storefront.tsx home, shop, product, checkout, orders, tracking
    pages/admin.tsx      dashboard, orders, products, inventory, customers
    style.css            the whole visual system
  worker/
    app.ts               route composition, auth middleware, SPA fallback
    admin.ts             admin API and order state machine
    store.ts             catalogue, checkout, order routes, Stripe webhook
    payments.ts          Stripe session creation and signature verification
    db.ts                schema, seed data, mappings, stock helpers
    auth.ts              Freebuff auth wiring and local preview identity
  shared/types.ts        types used by both sides
tests/app.test.ts        store and access-control tests on Miniflare D1
public/images/           product and hero photography
deploy.json              Freebuff Sites deployment manifest
```

## Deploying

The project deploys with Freebuff Sites as a prebuilt Worker plus static assets:

```sh
npm run build
```

Then deploy `deploy.json` through the Sites tools or the Publish button, with D1
provisioned as `DB` and Sign in with Freebuff enabled for the environment. Sites
injects `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER` and `APP_ORIGIN`; no secrets are
needed in the repository.

To host elsewhere, the Worker is a standard ES module with an `ASSETS` binding
and a `DB` D1 binding; any Cloudflare account with Wrangler can run it, and the
client is a static SPA in `dist/client`.

## Notes and limitations

- Product photography in `public/images` is AI-generated placeholder art.
- Demo mode records payments without charging a card; it is visibly labelled in
  the storefront and admin panel.
- Order numbers are sequential (`MF-1001`, `MF-1002`, …) and unique per database.
- There is no email delivery yet; order updates live in the customer's order
  timeline.

## License

MIT — see `LICENSE`.
