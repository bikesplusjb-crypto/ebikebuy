# Changelog

## Build 28: first full shop app (2026-11-30)
Moved into the ebikebuy repo at `shop/` so Render publishes it with the site.

**App**
- Left navigation: Dashboard, Repair queue, Customers, Bikes, Inventory, Settings. Works on phones.
- Repair tickets with per-shop numbers (#1, #2…), complaint, drop-off condition, safety flag, rush.
- Workflow: checked in → inspection → estimate pending → approved → waiting for parts / in progress → ready for pickup → completed (or cancelled). Only allowed moves are offered, and the database enforces them too.
- Inspection findings (edits logged).
- Estimates: part/labor/other lines, quantity, price, per-line taxable, tax rate, totals. Versions lock when sent; new versions copy the old lines; old versions are kept and marked replaced.
- Customer decisions recorded by staff, clearly labelled **pilot simulation**: approve / changes wanted / decline, with a note. Applies to one version only.
- Change orders: extra work after approval, with their own versions and decisions. They never touch the original approval.
- Inventory: items, SKU, supplier, cost, price, reorder level. Counts change only through Receive / Adjust / Take from stock, all recorded in stock history. Parts can't be deducted twice.
- Bikes: brand, model, year, type, private serial, odometer (mi/km), passport code, printable QR label (code only, no owner details).
- USB scanner box (F2): passport codes, ticket numbers, serials; works with or without Enter.
- Search by ticket #, customer name, phone digits, bike, serial, passport code.
- Ticket print view; CSV export of queue, customers, bikes, estimate lines, inventory and stock history (formula-safe).
- Staff join codes and roles (owner can change roles / remove); shop settings; switch shops.
- Demo mode: a separate shop marked DEMO with practice data. It can never write into a real shop.
- Archive instead of delete for customers, bikes and stock items.

**Database** (`sql/002_build28.sql`, run after 001)
- New tables: ticket_inspections, estimate_versions, estimate_items, approval_events, change_orders, inventory_items, inventory_movements, ticket_part_usage, ticket_status_transitions; ticket_activity renamed to ticket_activity_log.
- Row Level Security on every shop table; access only through shop membership; no anon access.
- Approvals, estimate versions, stock history and the activity log are read-only to users and written only by checked database functions. No deletes on tickets or ledgers.
- Converts Build 27 test data (statuses, priority → safety flag, ticket numbers, inspection notes).
- Doesn't depend on pgcrypto (Supabase installs it in a different schema).

**Tests**
- `sql/003_rls_tests.sql`: 52 security and rules checks across two shops, plus signed-out access. Rolls everything back.
- `tests/run.js` → "Shop app" section: money math, status rules match the database, double-deduction guard, scanner, search, CSV, no secret keys.
- Checked before handover against a local Postgres with Supabase-style roles and RLS, in headless Chrome: 58 click-through checks across all 12 acceptance tests. **Not yet run against your real Supabase project**: README step 2.4 does that.

## Build 27
Supabase starter: sign-in, shop creation, customers, bikes, tickets, first RLS policies.
