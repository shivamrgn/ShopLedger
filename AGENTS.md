# Repository Guidelines

ShopLedger is an internal billing, inventory and Khata (customer credit ledger) app for a Pune kirana/wholesale shop. It handles real money and GST figures, so correctness beats cleverness. Express 4 on Node (CommonJS, no build step, no frontend framework).

## Project Structure & Module Organization

- `server.js` builds the Express app, serves `public/`, mounts the four routers under `/api`, and serves the printable invoice at `GET /orders/:id/invoice`. It exports `app` and only calls `listen` when run directly, so tests can import it without opening a port.
- `routes/` is the HTTP layer only: `products.js` (products, coupons), `orders.js` (list, get, create, cancel), `customers.js` (Khata list, settle), `reports.js` (dashboard, GST reconciliation, pricing preview, admin export).
- `lib/` is the business logic:
  - `pricing.js` is the source of truth for order totals. It calls `coupons.js` and `tax.js`.
  - `inventory.js`: stock checks, reservation, release, summary.
  - `orders.js`: create, get, cancel, filtered list.
  - `ledger.js`: Khata charges, reversals, settlements.
  - `reports.js`: dashboard and GST reconciliation.
  - `invoice.js`: accountant invoice HTML and its figures.
  - `dates.js`: DD/MM/YYYY helpers and fiscal year.
  - `store.js`: JSON persistence and the audit log.
- `config.js` holds shop details, GST HSN slabs, inventory defaults, coupons and the admin key. `data/db.json` is live runtime data (products, customers, orders, settlements, auditLog, `nextOrderId`, `nextSettlementId`).
- `public/` is the vanilla-JS single-page UI: `index.html`, `js/app.js`, `css/style.css`.
- There is no `docs/` directory, no test directory, no lint config and no `/api/admin/reset` route, despite older notes. Do not reference them as if they exist.

## Build, Test, and Development Commands

- `npm start` runs `node server.js` on port 3000 (override with `PORT`).
- `npm test` is a placeholder that exits 1. It verifies nothing, so never cite it as evidence that a change works.
- Verify changes by running the affected code path against a **copy** of the data (see Data Safety), by calling the route with `curl` or `fetch`, and by checking the numbers by hand. State exactly what you ran in your summary.
- If you add tests, use Node's built-in runner (`node --test`, available on current Node LTS) to avoid new dependencies, put files in `test/` (for example `test/orders.test.js`), and wire `npm test` to it. Remove the placeholder.

## Coding Style & Naming Conventions

- Match the existing CommonJS style: single quotes, semicolons, `var`, function expressions, two-space indentation. Do not introduce `let`/`const`, arrow functions, classes, `async/await` or ES modules into existing files, and do not reformat files you are not otherwise changing.
- Lowercase filenames (`routes/orders.js`, `lib/inventory.js`). Export with `exports.name = ...` or `module.exports`, following the surrounding file.
- Keep request parsing and HTTP status codes in `routes/`. Put reusable rules in `lib/`. Routes must not re-implement pricing, tax, stock or ledger arithmetic.
- Preserve existing JSON field names and response shapes. The frontend in `public/js/app.js` consumes them directly, so check it before renaming or removing a field.
- Add no dependency unless it is clearly necessary. `body-parser` is redundant with `express.json()` on Express 4.16+, but leave it unless you are asked to change it.

## Money, Tax and Stock Rules (read before touching any calculation)

- **One calculation path.** `lib/pricing.js` `computeTotals` is canonical. Orders store `subtotal`, `discount`, `tax`, `total` computed there. Any other code that needs totals must call it, not re-derive them.
- **Rounding.** Every monetary value passes through `round2` after each arithmetic step, as the existing code does. Compare money with a tolerance (`< 0.01`), never `===`.
- **GST.** The rate comes from `tax.getRateForItem`: an explicit `gstRate`, else the `config.tax.hsnSlabs` entry for the item's `hsn`, else `defaultRate`. Order line items store `hsn` but not `gstRate`, so any code that reads only `gstRate` will silently fall back to 18%. Tax is charged on the post-discount taxable value. CGST and SGST are an equal split of total tax.
- **Coupons.** Codes are normalised with `coupons.normalizeCode` (trim, upper-case). The discount is capped by `maxDiscount` and by the subtotal, and applies only if `minOrder` is met. Coupon discount is apportioned across lines proportionally.
- **Stock.** Sellable stock is `stock - reserved`. A completed order deducts from `stock`. Cancelling must put the same quantities back, and it must read the line's `id` field.
- **Khata.** A customer's balance is `openingBalance + totalBilled - totalSettled`. Creating a khata order must enforce `creditLimit`. Cancelling must reverse exactly the debit that was charged.
- **Dates.** Dates are stored as `DD/MM/YYYY` strings. Comparing or sorting them as raw strings is wrong. Parse to a sortable key (`YYYYMMDD`) first, and use `dates.normalizeDateKey` for filter input, which may arrive as `YYYY-MM-DD`.
- **Atomicity.** Validate everything first, then mutate, then `store.write` once. If a step can fail after another has already mutated `db` (for example a Khata charge followed by a stock check), order the steps so a failure leaves nothing half-applied. Handlers re-read from disk on each request, so an exception before `store.write` discards in-memory changes.

## Known Issues (verified against the current code)

Do not "fix" these as a side effect of unrelated work, and do not write new code that depends on the buggy behaviour. If a task touches the area, fix it deliberately, say so in the PR, and add a test.

1. `inventory.check` rejects an order when `qty >= sellable`, so the last unit can never be sold.
2. `inventory.release` reads `items[i].productId` (line items have `id`) and decrements `reserved` instead of restoring `stock`. Cancelling an order does not return stock.
3. `routes/orders.js` coerces a quantity of zero or below to 1 instead of rejecting it, and trusts a client-supplied `status` (a new order can be created as `cancelled`).
4. `ledger.recordSettlement` does not coerce `amount` to a number. A string amount is concatenated into `totalSettled`. It also allows settling more than the outstanding balance.
5. `lib/invoice.js` computes its own figures instead of reusing `pricing.js`. It ignores HSN slabs (every line falls back to 18%) and applies the coupon to the tax-inclusive total. The result is that `/api/reports/gst-reconciliation` currently flags most orders as mismatched. The correct fix is to make the invoice reuse `pricing.computeTotals`, not to adjust the reconciliation.
6. `orders.list` sorts, and filters by date range, on `DD/MM/YYYY` strings, so ordering and date filters are wrong across months and years.
7. `config.adminKey` is a hard-coded secret, checked with loose `!=` from a query string, and it guards a full database export. Treat it as compromised, and do not copy the value into docs, logs or tests.
8. `store.write` overwrites `data/db.json` non-atomically with no locking. A crash mid-write corrupts it, and concurrent requests can lose updates.

## Testing Guidelines

- Prioritise tests where money or stock moves: coupon boundaries (exactly `minOrder`, `maxDiscount` cap, expired or unknown codes), HSN slab and rounding cases, stock limits (exactly the sellable quantity, one more, zero, negative), cancel restoring stock and reversing the Khata debit, credit-limit rejection, settlement validation and overpayment, `DD/MM/YYYY` filter and sort boundaries across month and year, and invoice figures matching `pricing.computeTotals`.
- `lib/store.js` hard-codes the path to `data/db.json`. Before writing tests, add an override (for example a `SHOPLEDGER_DB` environment variable that defaults to the current path) so tests run against a temporary file and never against live data.
- Tests are deterministic. Do not depend on today's date; pass the `date` explicitly or stub `dates.today`.

## Commits and Pull Requests

- There is no commit history to set a convention. Use short imperative subjects, for example `Restore stock on order cancellation`, and keep each commit to one concern.
- A pull request states the behaviour change, lists affected routes and modules, describes the verification you actually performed (commands run, inputs, results), and includes screenshots for visible UI changes.
- Call out explicitly any change to financial calculations (before and after figures for a sample order), to the `data/db.json` shape, or to an API response shape.

## Data and Configuration Safety

- `data/db.json` is live business data, not a fixture. Never edit, reset, reformat or commit changes to it as part of a code change. Do not start the server and exercise write routes against it. Run a copy instead: for example `cp -r` the project to a scratch directory (or point the test override at a temp file) and run there.
- Changing the db shape needs a backwards-compatible default in `store.ensureStructure` so existing files still load.
- Keep secrets out of source. Move `adminKey` to an environment variable and fail closed when it is unset. Required/supported environment variables:
  - `ADMIN_KEY`: secret required for `GET /api/admin/export?key=...` (disabled with `503` when unset).
  - `SHOPLEDGER_DB`: optional path override for the JSON database (defaults to `data/db.json`, or `/tmp/shopledger-db.json` on Vercel).
  - `PORT`: HTTP listen port when running `server.js` directly (defaults to `3000`).
- Never log or echo customer phone numbers, GSTINs or balances beyond what the existing audit log already records.
- The invoice and the UI interpolate user-supplied strings (customer names, notes, product names) into HTML. `lib/invoice.js` escapes with `esc`, but `public/js/app.js` has no escape helper and assigns HTML strings via `innerHTML` in many places (products, orders, customers, settlements, audit, reconciliation tables). That is a stored-XSS risk. When you touch those renderers, add an escape helper and use it. Never put unescaped data into `innerHTML`.