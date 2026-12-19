# ShopLedger

Internal wholesale & retail billing, inventory, and Khata (customer credit ledger) application for Corner Shop.

LIVE URL : https://shop-ledger-taupe.vercel.app/

## Features

- **POS & Order Desk**: HSN-based GST calculation (5%, 12%, 18%), proportional coupon discounts (`SAVE10`, `FLAT50`, `WELCOME`, `WHOLESALE15`), and live cart preview.
- **Inventory Management**: Physical stock vs. wholesale reserved holds, net sellable stock enforcement, and automatic stock restoration on order cancellation.
- **Customer Khata (Credit Ledger)**: Credit limit enforcement, automatic debit reversal on cancellation, and settlement tracking (Cash, UPI, NEFT).
- **Accountant GST Invoices & Audit**: Printable GST tax invoices (`/orders/:id/invoice`) and GST ledger-vs-invoice reconciliation (`/api/reports/gst-reconciliation`).

## Local Development

```bash
npm install
npm start
```

The server listens on `http://localhost:3000` (override with `PORT`).

## Running Tests

Tests run against an isolated temporary copy of `data/db.json` via `SHOPLEDGER_DB`:

```bash
npm test
```

## Environment Variables

- `PORT` — HTTP port for local server (default: `3000`).
- `ADMIN_KEY` — Secret key required for `GET /api/admin/export?key=...`. When unset, the export endpoint is disabled (`503`).
- `SHOPLEDGER_DB` — Optional path to the JSON database file (defaults to `data/db.json` locally, or `/tmp/shopledger-db.json` on Vercel).

## Deploying to Vercel

This repository includes `vercel.json` configured to run the Express app via `@vercel/node`.

1. Push the repository to GitHub.
2. Import the project in [Vercel](https://vercel.com/new).
3. (Optional) Add `ADMIN_KEY` in **Project Settings → Environment Variables**.
4. Click **Deploy**.

> **Note on Persistence:** On Vercel's read-only serverless filesystem, `lib/store.js` automatically seeds `/tmp/shopledger-db.json` from `data/db.json`. Changes persist within warm serverless instances; for durable multi-instance production persistence, connect an external database (e.g., Postgres or Redis/KV).
