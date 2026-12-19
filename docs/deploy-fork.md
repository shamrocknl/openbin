# Deploying the fork

This is a permanent fork of `akifbayram/openbin`. The server runs an image built from
**this** repository, never the upstream `edge` image.

## Git remotes

```sh
git remote add upstream https://github.com/akifbayram/openbin.git   # once
git fetch upstream
git log --oneline HEAD..upstream/main      # what upstream did since we last looked
git cherry-pick <sha>                      # take upstream fixes selectively
```

Do not merge `upstream/main` wholesale: the data model has diverged (see `docs/spec-stock-bins.md`).

## Compose service (server: `/opt/stack_productivity/docker_product.yaml`)

```yaml
  openbin:
    build:
      context: https://github.com/shamrocknl/openbin.git#main
    image: openbin:local
    pull_policy: never        # never replace our build with a registry image
    container_name: prod_openbin
    volumes:
      - ./openbin:/data
```

Keep the existing `env_file`, `environment` and `networks` lines of the service as they are.

Set `PUBLIC_BASE_URL=https://bins.rouwhorst.com` in the service environment (or `/opt/.env`). QR codes and printed labels then encode `https://bins.rouwhorst.com/b/<code>`, which any phone camera opens. Labels printed earlier (`openbin://...`) keep working in the in-app scanner.

## Rebuild

```sh
sudo docker compose -f /opt/stack_productivity/docker_product.yaml build --pull --no-cache openbin
sudo docker compose -f /opt/stack_productivity/docker_product.yaml up -d openbin
sudo docker logs -f prod_openbin     # migrations run on start
```

`build: context: <git url>#main` clones the fork on every build, so push to `main` first.
To build a branch, use `#branch-name`. Back up `./openbin` (SQLite file and photos) before a
release that contains a migration. The PWA caches aggressively: reload in a private window after an update.

## Phase 1 update: stock, bin types and notes

Migrations 0015 to 0018 run automatically on start. They add categories, units, bin types,
item kind/category/unit/status/size/owner, `bins.type_id` and the item history table.
Existing items become Durable, in stock, with their entered quantity (empty quantity becomes 1).
Existing bins get no type. Default units and bin types are seeded once (setting `seed_default_lists_v1`).

Before updating, back up `./openbin` (SQLite file and photos). Then rebuild as above, check
`logs prod_openbin` for the migration lines and reload the app in a private window (PWA cache).

## Phase 2 update: minimum stock, shopping list and expiry

Migrations 0020 to 0023 run automatically on start. They add `products` (items with the same
name, ignoring case, become one product), `location_minimums`, `bin_items.expiry_date` and the
amount, target bin and source columns on the shopping list. Existing items are linked to products
during the migration. Back up `./openbin` first, rebuild as above and reload in a private window.

## Phase 3 update: moving bins and products across locations

Migrations 0024 and 0025 run automatically on start. 0024 adds `bins.home_location_id`,
`home_area_id` and `back_by_date` (all empty = every existing bin is at home). 0025 adds
`bin_items.bring_to_location_id`. Nothing else changes for existing data.

Back up `./openbin` first, then pin the image the Action built for the merge commit
(`ghcr.io/shamrocknl/openbin:<short sha of the merge commit on main>`), pull and restart:

```sh
sudo docker compose --env-file /opt/.env -f /opt/stack_productivity/docker_product.yaml pull openbin
sudo docker stop prod_openbin
sudo tar czf /opt/backups/openbin-$(date +%F).tgz /opt/stack_productivity/openbin
sudo docker compose --env-file /opt/.env -f /opt/stack_productivity/docker_product.yaml up -d --no-deps openbin
sudo docker logs prod_openbin | grep -i migration
```

How moving works: `bins.location_id` / `area_id` are always where the bin is now. A *temporary*
move remembers the home in `home_location_id` (and area) until the bin goes home; a *permanent*
move makes the new place the home. Stock and minimums count at the bin's current location.

## Follow-up: search, lending and season reminders

Migration 0026 adds `bins.checked_out_to`, `checked_out_at`, `checked_out_by`, `checked_out_back_by` and
`season_reminder` (all empty for existing bins). Update the same way as the Phase 3 update above and
check `docker logs prod_openbin` for `0026_lend_and_reminders`.

## Follow-up: test run fixes

Migration 0027 adds `bin_items.owner_name` (empty for existing items): an owner without an account, such as a
family member. Check `docker logs prod_openbin` for `0027_item_owner_name`. Stock and moving dates are shown as
YYYY-MM-DD everywhere.
