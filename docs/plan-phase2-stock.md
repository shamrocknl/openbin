# Phase 2 plan: stock, shopping list, restock loop, expiry

Scope (from `docs/spec-stock-bins.md`): minimum stock per location, the automatic shopping list, the restock loop, expiry dates with warnings. Not in scope: moving bins, trip packing list, manual product linking UI (Phase 3).

## 1. What changes for you

- Item panel gets **Minimum stock** (consumable, perishable) and **Expiry date** (perishable).
- Contents list gets an **Expiry** column (amber within 14 days, red when expired), expired/expiring counts in the summary line, and a sortable Expiry header.
- The shopping list fills itself when the stock of a product at a location drops below its minimum, shows amount needed, location and the bin it goes back to, can be filtered per location, grouped by category and shared as text.
- Ticking an entry off opens a confirm dialog: amount bought (prefilled), bin (prefilled), optional new expiry date. Then the quantity goes up and History records a restock.
- Bin cards and the table show a small amber or red marker when a bin holds expiring or expired items.

## 2. The one design decision: products

The spec says the minimum applies to the location as a whole, "whichever shelf the stock is on" (five pantry shelves, one minimum). Today every item belongs to one bin only, so OpenBin cannot tell that "Pasta" on shelf 1 and "Pasta" on shelf 3 are the same thing. Phase 2 therefore adds the **product** from the data model table now (id, name, category, default unit). Items get a `product_id`, linked automatically by name (trimmed, case-insensitive). Phase 3 reuses it for stock across locations.

- Renaming an item re-links it to the product with the new name (created if missing).
- Stock of a product at a location = sum of quantities of its consumable and perishable items in active bins of that location. Durable items never count and never get a minimum.

## 3. Migrations

All additive, with sqlite and postgres variants and the schema files updated (same pattern as 0015 to 0019).

| # | Name | Changes |
| --- | --- | --- |
| 0020 | products | `products(id, name, name_key UNIQUE, category_id, default_unit_id, created_at)`; `bin_items.product_id`. Backfill in code: one product per distinct `lower(trim(name))` of existing items, taking category and unit from the first item, then set `product_id`. |
| 0021 | location_minimums | `location_minimums(product_id, location_id, min_stock INTEGER NOT NULL CHECK >= 0, PRIMARY KEY (product_id, location_id))`. |
| 0022 | item_expiry | `bin_items.expiry_date TEXT` (YYYY-MM-DD, nullable). |
| 0023 | shopping_list_stock | `shopping_list_items`: `product_id`, `amount_needed INTEGER NOT NULL DEFAULT 1`, `target_bin_id`, `source TEXT NOT NULL DEFAULT 'manual'` (manual, used_up, automatic). Partial unique index on `(location_id, product_id)` where `source = 'automatic'`. |

Existing data: every item gets a product, nothing gets a minimum or an expiry, existing shopping entries stay as `manual` with amount 1. No behaviour changes until you set a minimum or a date. Back up `./openbin` first, as before.

## 4. Server changes

- **Products**: find-or-create by name on item create, rename, import and duplicate. `GET /api/products` (with category, unit) and `PUT /api/products/:id/minimum` body `{ locationId, minStock }` (member or above; `null` or 0 removes it).
- **Items**: item JSON gains `product_id`, `expiry_date` and `min_stock` (for the item's location). PUT accepts `expiryDate` and `minStock`. Expiry is cleared when the kind is no longer perishable. Restock accepts an optional `expiryDate`.
- **Stock sync** (`syncShoppingForProduct(locationId, productId)`): computes stock and minimum; below minimum creates or updates the single `automatic` entry with `amount_needed = min - stock` and `target_bin_id` (the bin of the product's most recently changed item); at or above minimum deletes it. Called after use, quantity change, used up, remove, restore, move, delete, create, rename, kind change, restock, purchase and minimum change.
- **Used up**: if the product has a minimum, the automatic entry covers it (no second entry). Without a minimum it adds a `used_up` entry as today.
- **Shopping list API**: entries return `product_id`, `amount_needed`, `source`, `target_bin_id/name`, `category` (from the product), `unit`, `location_id/name`. New `GET /api/shopping-list?location_id=` across the user's locations (the existing per-location endpoint stays).
- **Purchase**: `POST /api/shopping-list/:id/purchase` body `{ amount, binId, expiryDate? }`. In the chosen bin it restocks the matching item of that product (or creates one with the product's category and unit), sets the expiry if given, records a `restocked` event with detail "bought", removes the entry, then re-syncs (a partial purchase leaves the remaining amount on the list). The old body-less call keeps working (amount = needed, bin = target).
- **Deleting an automatic entry** is allowed; it comes back at the next stock change while the product is still below minimum.
- Export and import carry `expiryDate` on items and a `minimums` list (product name, location name, minStock). AI context shows expiry and "below minimum". OpenAPI updated.

## 5. Client changes

- `src/features/stock/expiry.ts`: `expiryState(date, today)` returns `expired` (before today), `soon` (today up to 14 days ahead, inclusive) or `ok`; plus `expirySummary(items)` for the summary line. A date-only string is compared in local time.
- **ItemDetailPanel**: Minimum stock field (with "applies to all bins at this location; now N in total") and Expiry date field, driven by `fieldsForKind` (the TODO already in place).
- **ItemList**: Expiry column, colours, sortable header, summary "14 items · 2 out of stock · 1 expires this week · 1 expired". Restock dialog gets an optional expiry date.
- **ShoppingListPage**: rows show name, amount (with unit), location chip, target bin; location filter chips when you have more than one location; "Group by category" toggle; "Share" copies plain text; ticking off opens `PurchaseDialog` (amount, bin picker prefilled, expiry date for perishables).
- **Bin list**: `earliest_expiry` on the bin list query drives a small amber or red marker on card, compact card and table.

## 6. Commits (one PR, small commits)

1. docs: this plan
2. feat: products, location minimums, expiry and shopping list columns (migrations 0020 to 0023, backfill, tests)
3. feat: products and minimum stock in the item API
4. feat: expiry dates in the item API
5. feat: automatic shopping list sync
6. feat: purchase with amount, bin and expiry; shopping list across locations
7. feat: expiry and minimum stock in the item panel and Contents list
8. feat: shopping list page and purchase dialog
9. feat: expiry marker on bins; export, import, AI context, OpenAPI
10. docs: Phase 2 rebuild notes

Tests: migration and backfill, product linking and rename, stock sync (below, at, above, partial purchase, used up with and without minimum, inactive bins, durable ignored), purchase, expiry boundaries (today, day 14, day 15, yesterday), panel fields per kind, shopping page and dialog. Same checks as Phase 1 before pushing.

## 7. Assumptions (say if you want any changed)

- Amber is today up to 14 days ahead; red is yesterday and earlier. "Expires this week" in the summary means within 7 days.
- One expiry date per item row. Buying a second batch with a different date replaces the date; batches with separate dates are not tracked.
- The automatic entry's amount is computed, not editable.
- Minimum stock lives with the product and location, so it is the same whichever bin the item is in.
