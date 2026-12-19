# Phase 3 plan: locations and moving

Scope (from `docs/spec-stock-bins.md`, "Balancing stock between locations" and "Moving and checking out bins"): home and current position for bins, scan to move, bulk move and return home, the away-from-home card, products across locations, the trip packing list. Not in scope: checking a bin out to a person, season reminders (not in the phase 3 line of the spec; easy to add later).

I propose two PRs, so each is usable on its own:

- **3a, moving bins**: home and current position, temporary / permanent / return home, scan to move, bulk move, away-from-home card, search, History.
- **3b, across locations**: stock per location on the item panel, global search of items across locations, surplus hints, the trip packing list.

## 1. The one design decision: what "current position" is

Everything in OpenBin already hangs on `bins.location_id` and `bins.area_id` (permissions, items, minimums, shopping list). So that stays the **current position**. A bin only gets extra fields for its **home**:

- `home_location_id`, `home_area_id`: where the bin belongs. Empty means "at home".
- `back_by_date`: optional, for a temporary move.

A bin is **away** when `home_location_id` is set and differs from its current location or area. Nothing else in the app needs to change. Consequence: stock counts at the **current** location, so Christmas bins moved to the living room count where they are now (the same location here, but a camping box carried to Zeeland counts in Zeeland until it returns). Items move with the bin.

## 2. Migrations (3a)

| # | Name | Changes |
| --- | --- | --- |
| 0024 | bin_home | `bins.home_location_id TEXT`, `bins.home_area_id TEXT`, `bins.back_by_date TEXT` (YYYY-MM-DD), all nullable, no backfill: every existing bin is "at home". Index on `home_location_id`. |

Indexes go in `POST_MIGRATION_INDEXES` in `server/src/db/init.ts` (the lesson from the Phase 2 crash), and the schema files get the columns.

## 3. Server (3a)

- `POST /api/bins/:id/move` becomes `{ locationId, areaId?, mode: 'temporary' | 'permanent' | 'home', backBy? }` (old body `{ locationId }` = permanent, as today).
  - temporary: sets the current position; sets home to the old position if it was empty; stores `backBy`.
  - permanent: sets the current position and clears home and back-by.
  - home: current position = home, clears home and back-by.
  - Area must belong to the target location. Custom fields are remapped as today. Needs member or above on both locations (today: admin of the source). Moving inside one location (area change) is allowed.
- `POST /api/bins/bulk-move` `{ ids, locationId, areaId, mode, backBy }` and `bulk-return-home` `{ ids }` (cap 25 like bulk create).
- Bin JSON gets `home_location_id`, `home_location_name`, `home_area_id`, `home_area_name`, `back_by_date`, `is_away`.
- `GET /api/bins/away` for the dashboard card (all your locations, overdue first).
- History: a move writes a `bin_moved` row in `bin_item_events` (`item_id` null, detail "Garage → Living room, back by 2027-01-06", user, time). Return home writes "returned home".

## 4. Client (3a)

- Bin page: the bin menu gets **Move…** (dialog: location, area, "Temporarily, back by [date]" / "Permanently") and **Return home** (only when away). The side panel shows "Home" and "Now at" lines; away bins get an amber "Away" pill, red when past the back-by date.
- Bin list: select bins, then **Move** or **Return home**. Cards and search results show "in Living room (home: Garage)".
- **Scan to move**: on the scan page a "Move bins" mode: pick the destination once, then scan several bins in a row (a list builds up, each can be removed), then **Move all here**.
- Dashboard: **Away from home** card with the back-by date, overdue marked.

## 5. 3b: across locations

Products are already instance-wide and linked by exact name, and minimums are already per location, so 3b is mostly read paths and one new page:

- `GET /api/products/:id/overview` returns, per location you belong to: bins, quantity, minimum. The item panel gets a small table (location, bin, quantity, minimum) and lets you set the minimum of the other locations.
- Global search (and the Items list) show every location an item is at.
- **Surplus hint**: a shortage at one location shows "Oosterhout has 8 spare" next to the shopping entry (buy it, or take it along).
- New item field `bring_next_trip` (migration 0025: `bin_items.bring_to_location_id`, null by default). Marked items show as **in transit** in search until they are put in a bin at the destination.
- **Going to [location]** page (`/trip/:locationId`): (1) consumables below minimum there that another location has spare, amount = min(deficit, spare); (2) items marked bring next trip; (3) clothes: items with an owner, filtered by person, size and the season tag of their bin. Ticking an item on arrival asks for the destination bin and moves the item there (the existing Move to… across locations), so stock is right at both places.

## 6. Assumptions

- Stock counts at the bin's **current** location.
- A temporary move to the same location (garage shelf to living room) is just an area change plus home.
- "Clothes" has no category of its own in the spec; section 3 of the trip list uses owner, size and the bin's season tag, so nothing new to set up if you already tag and own items.
- Moving a bin needs member rights on both locations (today only admins can move between locations).

## 7. Tests

Server: move modes, home/return, area-in-location check, bulk caps, away list, history rows, upgrade from a Phase 2 database (the startup test from PR 17). Client: move dialog, scan-to-move list, away pill and card, bulk bar.
