# Phase 1 plan: bin page and item basics

Scope (from `docs/spec-stock-bins.md`): always-visible ⋯ menu, Notes tab, bin name and type, item kind,
category, quantity and unit, and the new item actions. Minimum stock, expiry, the automatic shopping list,
products across locations and bin moves are phases 2 and 3 and are not touched here.

## 1. What exists today (verified in the code)

- `bin_items(id, bin_id, name, quantity NULL, position, deleted_at, created_at, updated_at)`. A NULL quantity means "no quantity".
- `bins.name` is `NOT NULL`; `bins.notes` is a plain text column shown in the side rail; `bins.icon`/`color` are chosen per bin; `bins.status` (active/inactive) exists since migration 0014.
- Items are returned inside the bin as JSON (`BIN_SELECT_COLS` in `server/src/lib/binQueries.ts`) as `{id, name, quantity}`.
- Item routes: `server/src/routes/binItems.ts` (add, rename, reorder, quantity stepper, hard delete), `itemCheckouts.ts` (check out / return), `shoppingList.ts` (name + origin bin).
- The item ⋯ menu is hidden on desktop until hover (`ItemListActionMenu.tsx`), and `PATCH …/quantity` with a value ≤ 0 deletes the item.
- Migrations are numbered files in `server/src/db/migrations/`, run on start, with a SQLite and a PostgreSQL variant. `schema.sqlite.sql` and `schema.pg.sql` describe fresh installs and a parity test keeps them aligned.

## 2. Database migrations

All additive. Existing rows keep working. Each migration is idempotent and has both a SQLite and a PostgreSQL variant, and the two `schema.*.sql` files are updated to match.

**0015_item_stock_fields** (`bin_items`)
- `kind TEXT NOT NULL DEFAULT 'durable'` with CHECK in (`durable`, `consumable`, `perishable`)
- `category_id TEXT NULL` → `categories(id) ON DELETE SET NULL`
- `unit_id TEXT NULL` → `units(id) ON DELETE SET NULL` (NULL means pcs)
- `status TEXT NOT NULL DEFAULT 'in_stock'` with CHECK in (`in_stock`, `out_of_stock`). "Checked out" stays derived from `item_checkouts`, so it does not become a second source of truth.
- Backfill: `UPDATE bin_items SET quantity = 1 WHERE quantity IS NULL`.
- The column stays nullable on upgraded databases (SQLite cannot add NOT NULL without rebuilding the table). The API always writes a whole number ≥ 0 from now on, and fresh installs get `quantity INTEGER NOT NULL DEFAULT 1`.

**0016_categories_units**
- `categories(id, location_id, name, color, icon, created_at, updated_at, UNIQUE(location_id, name))`
- `units(id, location_id, name, abbreviation, UNIQUE(location_id, name))`, seeded per location with pcs, pack, can, bottle, jar, roll. The seed runs in the migration for existing locations and in the location-create path for new ones.
- Categories start empty. The spec's examples (Food, Clothing, Tools, Cleaning, Christmas) are offered as one-tap suggestions on the settings page, not forced.

**0017_bin_types**
- `bin_types(id, location_id, name, icon, color, default_item_kind, created_at, updated_at, UNIQUE(location_id, name))`, seeded with the nine types from the spec and their default kinds.
- `bins.type_id TEXT NULL` → `bin_types(id) ON DELETE SET NULL`. Existing bins stay untyped.
- `bins.name` stays `NOT NULL`, and "no name" is stored as an empty string. That avoids rebuilding the biggest table. Everything that shows a bin goes through one helper, `binDisplayName(bin) = name || short_code`.

**0018_item_events** (small audit table so "Remove keeps history" and "Used up" have somewhere to go)
- `bin_item_events(id, bin_id, item_id, item_name, action, quantity_delta, quantity_after, user_id, created_at)` with an index on `(bin_id, created_at)`.
- Actions in phase 1: `added`, `used`, `restocked`, `used_up`, `removed`, `moved`, `edited`. Phase 3 adds bin moves to the same History tab.

**Existing data.** Every existing item becomes `kind = durable`, `quantity = 1` (or its current quantity if one was set; we do not overwrite quantities people entered), `unit = pcs`, no category, `status = in_stock`. Existing bins keep their name, get no type, and notes stay exactly as they are.

## 3. API changes

Everything is under the existing auth, location-role and viewer-read-only rules, and is added to `server/openapi.yaml`.

- **Items**: `POST /api/bins/:id/items` and `PUT /api/bins/:id/items/:itemId` accept `kind`, `categoryId`, `unitId`, `quantity` (whole number ≥ 0). `kind` defaults from the bin's type, otherwise `durable`. Bin responses return the new fields on each item.
- **New item actions** (each writes a `bin_item_events` row and an activity-log entry):
  - `POST …/items/:itemId/use` `{ amount }` (consumable, perishable; floors at 0, and reaching 0 sets `out_of_stock`)
  - `POST …/items/:itemId/restock` `{ amount }` (consumable, perishable; sets `in_stock`)
  - `POST …/items/:itemId/used-up` (quantity 0, `out_of_stock`, and adds a shopping-list entry through the existing table)
  - `POST …/items/:itemId/remove` (soft delete via the existing `deleted_at`, kept in events)
  - `POST …/items/:itemId/shopping-list` (adds to the list, item unchanged)
  - `POST …/items/:itemId/move` `{ toBinId }` (moves within or across locations the user can edit; carries category and kind)
  - `DELETE …/items/:itemId` stays as the hard delete ("entered by mistake"), with no event.
  - Check out and Return keep their current endpoints, durable only. The server rejects Use or Restock on durable items and Check out on non-durable ones.
- **Quantity stepper**: `PATCH …/quantity` no longer deletes at 0. It sets 0 and `out_of_stock`.
- **Maintained lists**: `GET/POST/PUT/DELETE /api/locations/:id/categories`, `/units` and `/bin-types`, modelled on `tagColors.ts` (rename, merge, delete with reassignment). A bin type delete leaves bins untyped.
- **Bins**: create and update accept an optional `name` and `typeId`; list and detail return `type` (id, name, icon, color, default kind). The bin list gets a `type` filter next to area and tags. Search matches the type name and category names.
- **History**: `GET /api/bins/:id/events`.
- **Notes**: no schema change. Notes are stored as Markdown in `bins.notes`, so existing plain text is already valid and the AI, search and export keep reading it as text.
- **Touch points that read items and must not break**: export/import (`ExportBinV2` gets the new item fields, plus `binTypes`, `categories`, `units`; old exports still import), backup/restore, CSV export/import, AI prompt context and the AI command handlers (`itemHandlers`, `checkoutHandlers`), `inventoryMatcher`, `demoSeed`, the batch endpoint, and `src/types.ts`.

## 4. UI changes

- **Item row** (`ItemListRow`, `ItemListActionMenu`): ⋯ always visible (drop the hover-only opacity classes); − and + on the row for consumable and perishable items; columns Name · Category · Qty + unit · ⋯; out-of-stock items greyed and sorted last. The menu lists only the actions that apply to the item's kind, as in the spec table. Remove, Used up and Delete show an Undo message for 8 seconds (undo of a Delete re-creates the item from the client's copy; undo of Remove and Used up reverses the server action).
- **Add/edit item**: kind picker (defaulting from the bin type), category and unit pickers with "+ New", quantity field. In bulk add and the AI photo flow, new items take the bin type's default kind.
- **Summary line** above the list: "14 items · 2 out of stock".
- **Bin page** (`BinDetailTabs`, `BinDetailRail`): tabs become Contents · Notes · Files · Info · History. The side panel gets Name (inline, "Add a name"), Type (dropdown with "+ New type"), then Code, Area, Tags, Visibility. The notes box leaves the rail for the Notes tab. "Home" and "Currently at" are phase 3.
- **Notes tab**: full-height editor with headings, lists, links and checkboxes, autosaved through the existing `useAutoSaveBin`. Recommended: TipTap (StarterKit, TaskList, Link) with Markdown in and out, lazy-loaded so the main bundle does not grow.
- **Lists and cards**: show `binDisplayName` and the type icon (a Lucide icon from a built-in set); type filter on the bin list; settings pages for categories, units and bin types next to the tag settings.
- **Not in phase 1**: custom line-icon set and uploaded SVGs, the icon in the centre of the QR code, expiry colours, minimum stock. These need real label testing and belong with phases 2 and 3.

## 5. Order of work (one commit per logical change, tests with each)

1. Migrations 0015 to 0018, both schema files, migration tests (upgrade from a seeded v0.2.2-shaped database: all items durable, quantity 1, entered quantities kept; run twice; PG parity test).
2. Categories, units and bin-types routes and tests; seed on location create.
3. Item create/update fields and the item action endpoints, events, rules per kind; update tests that assumed delete-at-0.
4. Bin optional name, type, filter and search; `binDisplayName` through list, cards, labels, AI context.
5. Export/import, backup/restore, CSV, demo seed, OpenAPI.
6. Client: types, item row and menu, add/edit item, undo, summary line.
7. Client: bin page tabs and rail, Notes editor, History tab, settings pages, type filter.
8. Docs: rebuild and migration commands, CLAUDE.md notes.

Checks before each push: `npm run check`, `npx biome check .`, targeted vitest, then both full suites at the end. Note: `server/src/__tests__/demoGuard.test.ts` ("allows non-demo user") times out in the Claude sandbox on `main` as well, because it reaches for the network; it is not related to this work.

## 6. Questions that change the work

1. **Inactive bins.** Your PR 2 rule was that a bin holding contents cannot be made inactive. The spec says inactive bins keep their items and history. Which one wins? I would follow the spec once stock matters (a folded moving box and an unused pantry shelf both have history worth keeping), but it reverses the rule that is in the code now.
2. **Categories and units per location or shared?** I planned per location, like tags, so a delete or rename stays inside one location. With three locations you may prefer one shared list; phase 3's linked products would then be simpler. Changing this later means a data move.
3. **Notes editor.** TipTap (rich, about 100 KB gzipped, lazy-loaded) or a lighter Markdown textarea with a toolbar and preview (smaller, no inline checkboxes while typing)?
4. **Size and owner.** The spec lists them with clothes but not in phase 1. I left them out; adding two nullable columns now costs almost nothing if you want them.
5. **Type icon versus the bin's own icon and colour.** Bins already have a chosen icon and colour. I planned that the type supplies the default, and a bin's own choice wins.

## 7. Decisions (2026-12-18)

1. Inactive: keep the current rule. A bin that still holds items cannot be made inactive; empty it first.
2. Categories and units: scope (per location or shared) still open, waiting on Mark.
3. Notes: rich editor (TipTap, Markdown storage, lazy-loaded).
4. Size and owner: in Phase 1. Migration 0015 also adds `size TEXT NULL` and `owner_user_id TEXT NULL` (FK users, ON DELETE SET NULL) to `bin_items`, with fields in the item form, API and export.
5. Type supplies the default icon and colour; the bin's own choice wins.
