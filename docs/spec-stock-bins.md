# OpenBin functional spec: stock, bin types and moving bins

Dec 18, 2026 · @Mark Rouwhorst

## Purpose and scope

OpenBin should track stock, not only storage: what is used up, what must be bought again, and where things are across our two homes. Today it models every item as a durable object that is borrowed and returned, and every bin as a fixed storage box.

This spec covers changes to our own OpenBin fork, served at `https://bins.rouwhorst.com`. This is a permanent fork: the data model changes are too large to merge back, so we take upstream fixes selectively instead of following every release.

Use cases that drive it:

- **Pantry and household supplies**: food, cleaning products and batteries get used up and need restocking.
- **Clothes**: stored seasonally and divided between Oosterhout and the Zeeland chalet.
- **Balancing two homes**: seeing what is where, and what is missing at which location.
- **Seasonal bins**: Christmas bins live in the garage but spend a few weeks in the house each year.

Out of scope: barcode scanning of retail products, recipes and meal planning, and sharing outside the family.

## Item model

Each item gets a **kind** that decides how it behaves, and a **category** that says what it is. They are separate fields because they answer different questions: pasta and a winter coat are both stored at the chalet, but one gets used up and the other gets worn and comes back.

| Field | Values | Required | Purpose |
| --- | --- | --- | --- |
| Kind | Durable, Consumable, Perishable (fixed list) | Yes, defaults from the bin type | Decides which actions, quantity and expiry fields apply |
| Category | Maintained list, e.g. Food, Clothing, Tools, Cleaning, Christmas | No | Filtering, search and reporting by subject |
| Quantity | Whole number, default 1 | Yes | Current stock in this bin |
| Unit | pcs, pack, can, bottle, jar, roll (maintained list); no weights or volumes | No, default pcs | How the quantity is counted |
| Minimum stock | Number | No, consumable and perishable only | Below this, the item goes on the shopping list automatically |
| Expiry date | Date | No, perishable only | Drives expiry warnings and use-first sorting |
| Size | Free text | No | Clothes and shoes, e.g. 40, M, 152 |
| Owner | Family member | No | Whose clothes or gear it is |

Behaviour per kind:

- **Durable** (drill, Lego, camping gear): quantity is usually 1. It can be checked out and returned. It goes on the shopping list only when it is lost or broken.
- **Consumable** (batteries, toilet paper, screws, filament): quantity goes down with use and up with restocking. No checkout.
- **Perishable** (pasta, canned food, medicine): a consumable with an expiry date. Items expiring soonest are shown first.

Categories are maintained like tags: create, rename, merge and delete from a settings page, each with an optional colour and icon. Tags stay as they are, as free multi-value labels such as `gluten-free` or `winter`.

## Item actions

The item menu names what happened to the item, not a database operation. Today it offers only Check out and Delete (or Return and Delete), and “Delete” covers both “used up” and “entered by mistake”.

| Action | Available for | Meaning | Effect |
| --- | --- | --- | --- |
| Use one / Use… | Consumable, perishable | Some was used | Quantity −1 or −n; below minimum stock → onto the shopping list |
| Restock… | Consumable, perishable | Bought more | Quantity +n, optional new expiry date |
| Used up | All | Gone, buy again | Quantity to 0, item kept as “out of stock” and added to the shopping list |
| Remove | All | Gone, not needed again | Removed from the bin, kept in history |
| Add to shopping list | All | Running low, still have some | Stays in the bin, added to the list |
| Check out | Durable | Borrowed, comes back | Marked Out with who and when |
| Return / Return to other bin | Checked-out durable | Came back | Back in this or another bin |
| Move to… | All | Put somewhere else | Moves to another bin, also at another location |
| Delete | All, under a separator | Entered by mistake | Permanently removed, no history |

Interaction rules:

- The ⋯ button is **always visible**, not only on hover, so it works on a phone.
- Quantity has inline − and + buttons on the row, so the most common action needs one tap.
- Remove, Used up and Delete show an Undo message for 8 seconds.
- A “used up” item stays in the bin as out of stock, greyed out with quantity 0. That keeps its place, category and minimum stock for the restock.

## Bin model

A bin is any place that holds items and carries a label, from a moving box to a pantry cupboard. It gets an optional name and a type; the generated code (such as QWRBET) stays the bin’s identity and QR target.

| Field | Values | Required | Purpose |
| --- | --- | --- | --- |
| Code | Generated, e.g. QWRBET | Yes, as today | QR label and unique ID |
| Name | Free text, e.g. “Christmas lights”, “Pantry, top shelf” | No | Shown instead of the code wherever set; the code stays visible small |
| Type | Maintained list | No | What kind of container it is |
| Default item kind | Durable, Consumable, Perishable | No, taken from the type | Kind for new items added to this bin |
| Home location | Location and area | Yes, as today | Where the bin belongs (see Moving bins) |

Bin types are maintained like tags: create, rename, merge and delete, each with an icon, a colour and a default item kind. Starting set:

| Bin type | Default item kind |
| --- | --- |
| Plastic storage box | Durable |
| Moving box | Durable |
| IKEA Samla | Durable |
| Drawer | Durable |
| Pantry cupboard | Perishable |
| Pantry shelf | Perishable |
| Fridge / freezer | Perishable |
| Supply cupboard | Consumable |
| Wardrobe / clothes box | Durable |

The bin list and filters gain Type next to Area and Tags, so “show all pantry places” is one filter.

**Type icons.** Every bin type has its own icon, so a bin’s kind is recognisable at a glance in lists, search results and on its label:

- Line icons in one consistent style: storage box with lid, cardboard moving box, drawer, cupboard with doors, open shelf, fridge, wardrobe. The “IKEA Samla” type gets a generic clear storage box drawn in that shape, not IKEA’s logo.
- A built-in set covers the starting types; a custom type can use any icon from the set or an uploaded SVG.
- The icon shows next to the name in the bin list, the bin page header and search results.

**Icon in the QR label.** The type icon is printed in the centre of the bin’s QR code:

- The QR code is generated with the highest error correction (level H), which tolerates about 30% of the code being covered; the icon covers at most about 20% of the area, on a white square with a margin, so scanning stays reliable.
- The label shows the icon in the QR, the bin name in large text and the code (e.g. QWRBET) small underneath.
- A setting per label template turns the icon on or off, for very small labels where it would make the code hard to scan.
- Every icon is tested with a phone camera at the smallest supported label size before it goes into the built-in set.

**Inactive and delete.** Every user can set a bin to **inactive**: it disappears from lists, search and the shopping list, keeps its items and history, and can be reactivated. Only admins can **permanently delete** a bin, and only after it is inactive.

## Bin page layout

Notes move to their own tab so they can hold long text, and the side panel shows the bin’s identity: name, type, where it belongs and where it is now.

**Tabs** (main column): Contents · **Notes** · Files · Info · History.

- **Notes**: a full-height editor with basic formatting (headings, lists, links, checkboxes), saved automatically. Suited to packing lists, “what goes where” and instructions.
- **History**: a log of items added, used, removed and moved, and bin moves (see Moving bins).

**Side panel**, top to bottom:

1. Name (optional, inline editable; placeholder “Add a name”)
2. Type (dropdown from the maintained bin types, with “+ New type”)
3. Code (as today: copy and edit)
4. Home: location and area
5. Currently at: shown only when the bin is away from home, with Return button
6. Tags
7. Visibility

**Contents tab** changes:

- Columns: Name · Category · Qty + unit (with − and +) · Expiry · ⋯
- Out-of-stock items are greyed and sorted last; expired items are marked red, expiring within 14 days amber.
- A summary line above the list, e.g. “14 items · 2 out of stock · 1 expires this week”.

## Shopping list and restocking

The shopping list fills itself from stock levels and closes the loop when things are bought: ticking an item off puts the quantity back in its bin.

How items get on the list:

- **Automatically** when a consumable or perishable drops below its minimum stock, with the amount needed to get back to minimum.
- From the item menu: **Used up** or **Add to shopping list**.
- By hand with **Add**, linked to an existing item or as free text.

Each list entry shows: name · amount needed · for which location · the bin it goes back to.

When an entry is ticked off as bought:

1. Confirm the amount bought (prefilled with the amount needed).
2. Confirm the bin it goes into (prefilled with its own bin; can be changed).
3. Optionally enter the new expiry date for perishables.
4. The bin’s quantity goes up, the entry leaves the list, and History records the restock.

The list can be filtered per location (Oosterhout, Zeeland) and grouped by category, so it reads like a shop route: Food, Cleaning, Hardware. A “Share” action copies it as plain text for WhatsApp.

## Balancing stock between locations

The same item can exist at several locations, each with its own target, and OpenBin tells us what to buy and what to take along before a trip. Today OpenBin has one location; we set up three: Oosterhout, Zeeland (chalet) and External storage.

**Shared item names across locations.** “Toilet paper” in the Oosterhout supply cupboard and in the chalet pantry are linked as one product, with stock per location. The item page shows a small table: location · bin · quantity · minimum.

**Minimum stock per location.** Each location sets its own minimum, e.g. toilet paper: 12 at home, 6 in Zeeland. A shortage at one location suggests two options: buy it, or take it from the other location if that one has a surplus.

**Trip packing list.** A “Going to Zeeland” action builds a list of:

1. Consumables below minimum in Zeeland that Oosterhout has spare.
2. Items marked “bring next trip” by hand, for example a winter coat or a tool.
3. Clothes per family member, filtered by season (tag) and size.

Ticking items off on that list moves them to a bin at the destination when we arrive, so stock stays right at both places.

**Where is it?** Global search shows every location an item is at, with the bin’s name and area. An item marked “bring next trip” is shown as “in transit” until it is put in a bin.

## Moving and checking out bins

A bin gets a **home** (where it belongs) and a **current position** (where it is now), so the Christmas bins can be “in the living room until 6 January” without losing their place in the garage.

| Bin action | Example | Effect |
| --- | --- | --- |
| Move temporarily | Christmas bins to the living room | Current position changes, home stays; optional “back by” date |
| Return home | After Epiphany | Current position = home again |
| Move permanently | Camping box moves to the chalet | Home and current position both change |
| Check out to a person | Lending the party box to a friend | Marked Out with who, when and “back by” date |

How it works in practice:

- **Scan to move**: scan a bin’s QR code, tap “Move here”, pick the area. Scanning several bins in a row moves them all, e.g. five Christmas bins in one go.
- **Bulk select**: on the bin list, select bins and choose Move or Return home.
- **Away from home**: a dashboard card lists every bin not at its home, with the “back by” date; overdue ones are marked.
- **Search** shows both: “Christmas lights — in Living room (home: Garage)”.
- Items inside a moved bin move with it; nothing is changed per item.

A bin’s History tab records every move with date and person, so “where was this last year?” has an answer.

## Parked ideas

Further features (voice commands, Home Assistant, receipt scanning, stocktake mode and more) are parked on Parked ideas until phases 1–3 are in use.

## Data model changes

All changes add fields or tables; existing bins and items keep working, with new fields empty and every existing item treated as Durable with quantity 1.

| Object | Change | Fields |
| --- | --- | --- |
| Item | New fields | kind, category\_id, quantity, unit\_id, min\_stock, expiry\_date, size, owner\_user\_id, purchase\_date, price, warranty\_end, document\_url, status (in stock / out of stock / checked out / in transit) |
| Product | New table, links the same item across locations | id, name, category\_id, default\_unit\_id |
| Location minimum | New table | product\_id, location\_id, min\_stock |
| Category | New maintained list | id, name, colour, icon |
| Unit | New maintained list | id, name, abbreviation |
| Bin | New fields | name, type\_id, home\_location\_id, home\_area\_id, current\_location\_id, current\_area\_id, back\_by\_date, checked\_out\_to, season\_reminder |
| Bin type | New maintained list | id, name, icon, colour, default\_item\_kind |
| Bin notes | Changed | Rich text instead of a short plain field |
| History event | New table, extends the activity log | bin\_id, item\_id, action, quantity\_delta, from\_position, to\_position, user\_id, timestamp |
| Shopping list entry | New fields | product\_id, location\_id, amount\_needed, target\_bin\_id, source (automatic / manual / used up) |

## Phasing and open questions

Build in four phases, each usable on its own; phase 1 already fixes the menu and bin page and makes the pantry workable.

1. **Bin page and item basics**: always-visible ⋯ menu, Notes tab, bin name and type, item kind, category, quantity and unit, the new item actions.
2. **Stock**: minimum stock, the automatic shopping list, the restock loop, expiry dates and warnings.
3. **Locations and moving**: home and current position for bins, scan to move, the away-from-home card, products across locations, the trip packing list.
4. **Parked ideas**: chosen from the Parked ideas tab once phases 1–3 are in use.

Decisions:

- **Permanent fork.** We build our own image from the fork and stop pulling the upstream `edge` image (the current compose file has `pull_policy: always`, which would replace our build). Upstream fixes are cherry-picked; small generic features (always-visible menu, direct label printing) can still be offered upstream.
- **Minimum stock per location.** A pantry with five shelves is one area (“Pantry”) with five bins; the minimum applies to the location as a whole, whichever shelf the stock is on.
- **Whole numbers with a unit.** Quantities count units (3 cans, 2 packs); no weights or decimals.
- **Delete rights.** Everyone can set a bin or item inactive; only admins can permanently delete.
- **Zeeland access.** The telamon Pi-hole gets the `bins.rouwhorst.com` record on the next visit to the chalet.

Open questions:

- [ ] Products across locations: link items by exact name automatically, or link them by hand?
