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
