# Project Plan — fashion-commerce

Premium fashion e-commerce platform: women's clothing, children's clothing,
accessories and underwear, sold online and in physical boutiques from one
inventory, with Persian (RTL) and English (LTR), multi-currency pricing, an
AI stylist, visual search, future virtual try-on, and a full admin dashboard.

Work is delivered in small, verifiable phases. Each phase ends with
`npm run check` (lint + typecheck + build) green, plus the tests that phase
introduces.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Foundation: Next.js app, i18n/RTL, env validation, design tokens, module boundaries, docs | **Done** |
| 1 | Quality gates: Vitest, Playwright, CI workflow, Dockerfile + docker-compose (Postgres) | **Done — local verification complete on Windows** (see "Phase 1 — verification"); still pending: the first real GitHub Actions run; remaining item: two localized-404 e2e tests are `fixme` |
| 2A | Data foundation: DB pool, transaction helper, migration runner (checksums, safe down), transactional outbox + `handled_events`, real-PostgreSQL tests | **Done — local verification complete on Windows** (see "Phase 2A"); still pending: the first real GitHub Actions run |
| 2B | Identity: users, scrypt passwords, sessions (`__Host-session`), login throttling, CSRF, kernel authorization contracts | **Done — local verification complete on Windows** (see "Phase 2B"); still pending: the first real GitHub Actions run |
| 2C | Catalog: products, variants (composite FKs), categories, brands, attributes, localized content, image metadata (no prices) | **In progress — Steps 1–5B committed; Step 6 (publication and storefront reads) awaiting review** (see "Phase 2C") |
| 2D | Inventory: locations, ledger, reservations, DB-function-only writes, delta-matrix tests | Planned |
| 2E | Integration: composition root wiring, end-to-end flows, hardening | Planned |
| 6 | Storefront: category/product pages, search, cart | Planned |
| 7 | Commerce: checkout, orders, multi-currency price lists, payment & shipping ports (sandbox adapters only) | Planned |
| 8 | POS: registers, shifts, in-store sales against unified stock | Planned |
| 9 | Customers & marketing: accounts, addresses, promotions, gift cards | Planned |
| 10 | Finance & analytics: ledgers, reconciliation, reporting | Planned |
| 11 | AI: provider port, stylist, embeddings, visual search; virtual try-on research | Planned |

## Phase 0 — delivered

- Next.js 16.4 App Router, React 19.3, TypeScript (strict + `noUncheckedIndexedAccess`), Tailwind CSS 4.3, ESLint 9.
- Locale routing under `/{locale}` (`fa` default, `en`), negotiated in `src/proxy.ts`; `<html lang dir>` per locale.
- Vazirmatn for Persian; Cormorant Garamond + Instrument Sans for Latin; self-hosted via `next/font`.
- Zod-validated environment (`src/config/env.ts`), checked at boot via `src/instrumentation.ts`.
- Localized `error.tsx` / `not-found.tsx`, bilingual `global-error.tsx` / `global-not-found.tsx`.
- 12 business modules with declared ownership and an acyclic dependency graph; deep imports blocked by ESLint.
- Design tokens (brand palette, contrast-checked), base UI primitives, foundation home page.
- Money primitives in integer minor units with IRR/toman display handling.

## Phase 1 — delivered

- Vitest unit tests: locale config and `switchLocalePath`, money helpers, env validation, module registry and `findDependencyCycle`.
- Playwright e2e (Chromium, production build): default-locale redirect, Persian RTL / English LTR, language switching and cookie, global bilingual 404. Localized-404 tests are `fixme` until a route calls `notFound()`.
- `docker-compose.yml` with pinned PostgreSQL 18.6, persistent volume, health check, localhost-only throwaway credentials; `.env.example` updated.
- Multi-stage `Dockerfile` using opt-in `output: "standalone"` (ADR-012) and `.dockerignore`.
- GitHub Actions CI: lint, typecheck, unit tests, build, Playwright, and a Docker image build.

## Phase 1 — verification

Run locally on Windows (Docker Desktop) after integration. No source, dependency or test changes were needed.

| Check | Result |
| --- | --- |
| `npm run typecheck`, Vitest, ESLint, production build | Pass |
| Playwright e2e | 17 passed, 2 intentionally skipped (the localized-404 `fixme` tests) |
| Playwright Chromium download | Blocked by the regional CDN (HTTP 403); fell back to installed Windows Chrome (`PLAYWRIGHT_CHANNEL=chrome`), and all executed e2e tests passed |
| `docker compose config` | Pass |
| PostgreSQL 18.6 container | Running and healthy |
| Docker image `fashion-commerce:latest` | Build passed (exit 0) |
| Application container | Running and Healthy; HTTP smoke test `GET /fa` returned 200 |

Local Phase 1 verification is complete.

Pending:

- The first real GitHub Actions run (the workflow is in place but has not yet run on GitHub).

Remaining item:

- Two localized-404 e2e tests stay `test.fixme` until a route under `[locale]` calls `notFound()` (planned with the first dynamic route, the catalog phase).

## Phase 2A — data foundation

Scope: infrastructure only. Phase 2A added no Identity, Catalog or Inventory tables (ADR-013 to ADR-021).

- Dependencies (exact): `drizzle-orm` 0.45.4, `pg` 8.23.1; dev: `@types/pg` 8.23.1, `drizzle-kit` 0.31.11, `tsx` 4.23.15.
- `src/shared/db`: pool, `runInTransaction` (retries 40001/40P01), migration runner (SHA-256 checksums, advisory lock, drift detection, up/down policy lint, safe down with `fc_assert_*` guards, production down blocked by default).
- `src/shared/events`: transactional outbox, dispatcher (`SKIP LOCKED`, per-event savepoint, backoff, dead letter), `handled_events` de-duplication.
- Migration `drizzle/0001_foundation`: guard and grant helper functions, `outbox_events`, `handled_events`.
- Tests: `npm test` (unit) and `npm run test:db` (real PostgreSQL; throwaway databases, never the dev database). CI has a `database` job on `postgres:18.6-alpine`.
- Verified in a Linux cloud copy against PostgreSQL 18.6 (lint, typecheck, unit, integration, `db:check`), then on Windows on 2026-11-14 (`npm ci`, lint, typecheck, unit tests, `db:check`, `npm run test:db` against the Compose PostgreSQL, production build): all passed, and the throwaway test databases were removed.
- No migration has been run against the development database.

## Phase 2B — identity & access

Scope: service layer only (ADR-022, ADR-023). No HTTP routes, no UI, no SMS OTP, no OAuth.

- Kernel: `src/shared/kernel/authorization.ts` (Actor, Permission, Scope, Authorizer, RequestContext with `can`/`authorize`, catalog merge).
- Migration `drizzle/0002_identity`: nine tables, least-privilege grants (audit log append-only for the app role), guarded `down.sql`.
- `src/modules/identity`: domain (scrypt, keys, cookie, CSRF, throttle policy, grants), application services (login, sessions, throttle, audit, users, authorizer, catalog sync, request context) and `createIdentity()`.
- CLI: `npm run identity:create-admin`. Startup check for an insecure site URL in production.
- Tests: unit tests for the domain and kernel; integration tests on a throwaway PostgreSQL (schema drift, down guard, audit immutability, login, throttling, sessions, rotation races, RBAC, last-owner protection).
- Runner tests now copy only `0001_foundation` into their fixtures so later module migrations do not affect them.
- Known limits: distributed attackers can keep one account at the 15-minute delay (no hard lockout by design); scrypt uses the libuv thread pool (throttling bounds it); no audit retention or archival yet; no route handlers yet.
- Verified on Windows on 2026-11-15 against the Compose PostgreSQL 18.6: `npm run check` (lint, typecheck, 205 unit tests in 16 files, `db:check` with 2 migrations, production build) and `npm run test:db` (95 integration tests in 5 files) all passed; no throwaway `fc_test_` databases or `fc_` roles remained afterwards.
- Not run in GitHub Actions yet. No migration has been run against the development database.

## Phase 2C — catalog

Approved scope: service layer only (ADR-024, ADR-025). No prices, stock, HTTP routes, UI, seed data or collections. Delivered in steps, each reviewed before the next.

| Step | Scope | Status |
| --- | --- | --- |
| 1 | ADR-024/025, migration `drizzle/0003_catalog`, `src/modules/catalog/infrastructure/schema.ts`, schema and constraint integration tests | **Done** (commit `93a31d9`) |
| 2 | Domain: slugs, SKU/GTIN, variant matrix, category tree, publication rules, permission catalog, unit tests | **Done** (commit `ee7a335`) |
| 3 | Taxonomy services: categories, brands, attributes and values | **Done** (commit `936aba7`) |
| 4 | Products, translations, descriptive attributes | **Done** (commit `142032f`) |
| 5A | Axes and variants | **Done** (commit `3f85bce`) |
| 5B | Media assets and product images | **Done** (commit `ae9a163`) |
| 6 | Publication and the public storefront read model | **Implemented; awaiting review** |
| 7 | Docs and Windows verification script | Planned |

Step 1:

- Migration `0003_catalog`: 19 tables, the GTIN check function, a deferred trigger for axis positions, least-privilege grants (no `DELETE` on master rows) and a guarded `down.sql`.
- Integration tests (`src/modules/catalog/catalog-schema.int.test.ts`): Drizzle parity (columns, generated columns, CHECK, UNIQUE, foreign keys, indexes), an up/down round trip back to the exact previous schema, FCD01 refusal with data, no seed rows, app-role privileges, and the key constraints (primary category membership, axis and value ownership, variant combinations, frozen axes, SKU/GTIN, typed descriptive values, image views and colour links, slugs).
- `identity.int.test.ts` now migrates only up to `0002_identity`, so its down-migration tests keep reverting identity rather than the newest migration.
- No migration has been run against the development database.

Step 2 (ADR-026; no migration, no database change):

- `src/modules/catalog/domain/`: pure rules returning `Validation` results with every issue — text and slug normalization, keys, SKU, GTIN barcodes, swatches, translations (Persian required to publish), category tree (no cycles, depth ≤ 4), attribute definitions and typed descriptive values, product axes (≤ 3, at most one colour axis, frozen once variants exist), variant plans (one offered value per axis, unique combinations, ≤ 100 per product), image metadata and image sets (colour links only to the colour axis), lifecycle transitions and publish readiness, the permission catalog and ID-only event contracts.
- `@/modules/catalog` now exports `catalogAuthorization`, `CATALOG_PERMISSIONS` and `CATALOG_EVENT_TYPES`.
- Tests: unit tests per domain file, and `catalog-domain.int.test.ts`, which checks that the domain validators accept exactly what the 0003 constraints accept (slugs, keys, SKUs, GTINs, every attribute-definition combination, decimals, swatches, asset metadata, translation limits).

Step 3 (ADR-027; no migration, no database change):

- `src/modules/catalog/application/`: `createCatalog({ pool, now })` with category services (create, update, move, reorder, archive, restore, tree), brand services (create, update, archive, restore, list) and attribute services (create, update, archive, restore, list; values: create, update, reorder, archive, restore).
- Every write: `ctx.authorize("catalog:taxonomy.manage")`, domain validation, one transaction with the change and an ID-only outbox event; expected failures return a `Validation` with issues. Admin reads need `catalog:products.read`.
- Tests: `catalog-taxonomy.int.test.ts` (authorization refusals for every write, reads, all service rules, concurrent creates and tree changes, rollback of a failing operation, events) and unit tests for the shared helpers.
- Known limitations: concurrent edits of the same taxonomy item are last-write-wins (no version check yet); taxonomy changes are not audited (outbox events are notifications, not history); the real authorizer is wired in 2E.

Step 4 (ADR-028; no migration, no database change):

- `catalog.products`: `create` (draft, Persian required), `update` (optimistic locking on `products.version`; translations, brand, primary and additional categories, descriptive values — each section optional and replacing), `archive` / `restore` (`catalog:products.publish`), `get` (admin view). Domain rules for category assignment and brand choice in `domain/products.ts`.
- Events: `catalog.product.created`, `catalog.product.updated`, `catalog.product.archived`, `catalog.product.restored` (ID-only, same transaction).
- Shared fix: `pgErrorCode` now looks through Drizzle's `DrizzleQueryError` to the PostgreSQL error (`cause`). Before, `runInTransaction` never retried serialization failures or deadlocks raised by Drizzle queries, and unique-violation mapping missed them.
- Tests: `catalog-products.int.test.ts` (authorization, validation, slugs, optimistic locking incl. concurrent updates, section replacement, primary switch, archived references, rollback, archive/restore, concurrent creates), domain and helper unit tests.

Step 5A (ADR-029; no migration, no database change; step 6 "Images" is now 5B):

- `catalog.variants`: `setAxes`, `offerValues`, `withdrawValues` (these take `expectedVersion`), `create` (variants), `updateBarcode`, `discontinue` (these lock the product and increment its version without `expectedVersion`) and `list`. All writes need `catalog:products.manage`; `list` needs `catalog:products.read`. Domain rules are reused from `domain/axes.ts`, `domain/variants.ts` and `domain/codes.ts`.
- New issue codes: `axis_in_use`, `value_in_use`. Unique-violation mapping now covers `variants_sku_unique`, `variants_barcode_unique` and `variants_combination_unique`.
- Events: `catalog.variant.created` / `catalog.variant.discontinued`; axis, value and barcode changes emit `catalog.product.updated`.
- Tests: `catalog-variants.int.test.ts` (authorization, axes, offered values, variants, barcode, discontinuation, and deterministic concurrency tests that order competing calls with a lock held on the product row).

Step 5B (ADR-030; no migration, no database change):

- `catalog.media`: `registerAsset` (insert-only metadata, conflicts on storage key or hash are explicit issues), `setProductImages` (one full-set write with `expectedVersion`, diff by asset so image IDs are preserved, first image is primary, at most one front and one back per colour group, optional alt text, an active product keeps at least one image, no-op detection), `getAsset` and `listImages`. Permissions: `catalog:media.manage` for writes, `catalog:products.read` for reads.
- New issue codes: `duplicate_view`, `asset_not_found`, `storage_key_taken`, `asset_hash_taken`. The product-lock helpers are now shared in `application/product-lock.ts`.
- Event: `catalog.product.updated` for a real image change; asset registration emits none.
- Tests: `catalog-media.int.test.ts` (authorization, asset conflicts and races, set/diff/no-op behaviour, reference protection both ways, deterministic races against axis and value changes, archive and concurrent sets, and a rollback test) plus new domain unit tests.
- Left to the publishing step: publish-time validation and the last-active-variant guard.

Step 6 (ADR-031; no migration, no database change):

- `catalog.publication`: `publish` and `unpublish` (`catalog:products.publish`, `expectedVersion`), applying the existing publication rules with every blocking issue reported together; events `catalog.product.published` / `unpublished`. `variants.discontinue` now refuses the last active variant of an active product (`no_active_variant`).
- `catalog.storefront` (no permission, repeatable-read): `categoryTree`, `getCategory`, `listProducts` (published only, newest first, category subtree, paginated) and `getProduct`, returning plain DTOs with Persian fallback and every locale's slug; no internal data is exposed.
- Tests: `catalog-publication.int.test.ts` (authorization, blocking reasons, repeat and stale versions, the variant guard, and deterministic races against variant discontinue, image clearing, a second publish, and category and brand archives) and `catalog-storefront.int.test.ts` (visibility rules, localization and fallback, slug resolution, cards, product pages, pagination and exposure of internal data). All data is built through the real services.
- Next (Phase 6A, needs review before starting): storefront shell, navigation and empty states with repository-owned generated SVG editorial artwork under `public/images/editorial` (never catalog media), a development-only preview of unpublished products guarded against production, and the server-side wiring of the catalog.

Phase 6A, step S1 (ADR-032; no migration, no database change, no catalog change):

- Palette: Deep Burgundy `#4A1F2D`, Champagne `#B69A70`, Warm Ivory `#F2EDE5`, main text `#24151B`, with derived neutrals; `palette-contrast.test.ts` enforces the WCAG pairings.
- `APP_ENV` (`development` / `preview` / `production`) and the separation rules in `src/config/app-env.ts`, applied at boot: production refuses any `PREVIEW_*` setting, a preview needs credentials and its own `preview` database.
- Preview gate: `src/proxy.ts` now runs on every request (no matcher) and, in a preview, requires Basic Auth for pages, API routes, static assets and `robots.txt`, with `X-Robots-Tag: noindex` on every response; `deploy/preview/Caddyfile` is the template for the primary, independent layer.
- Not deployed yet: the preview server, its compose file and database come in step S6. Next: S2 runtime wiring, S3 shell and navigation, S4 cinematic home, S5 e2e and accessibility pass.

## Explicit non-goals (for now)

- No real payment provider, credentials, deployment, or production data.
- No full database schema; each module adds its own tables in its phase.
- No dependency is added before the phase that needs it.

## Open questions for the product owner

- Brand name (resolved 2026-11-28): `AVENOOR` in Latin script and «آونور» in Persian. The header wordmark is set as text.
- Launch currencies and whether IRR prices display in toman (current default) or rial.
- Which payment providers (domestic Shaparak gateways vs. international) to target first.
- Additional locales (e.g. Arabic) — the i18n layer already supports adding them.

Phase 6A, step S2 (storefront shell; no catalog data, no database change):

- Responsive header (mobile menu, visual search panel, account and bag entry points), full footer, editorial home (hero, four collections, brand story, in-store and online experience) and empty-state pages for each collection, the bag and the account. Artwork is repository-owned SVG in `public/images/editorial`; no products, prices or availability are shown. Search, sign-in and the bag have no backend yet and say so.

Phase 6A, step S2 revised (ADR-033; no catalog data, no database change): the first S2 look was replaced by a light, photography-led luxury editorial storefront: Warm Ivory, Sand, Deep Wine, Champagne and Espresso; a three-slide accessible campaign hero; photography tiles for the four collections; an editorial selection and styling section (clearly not products); brand story; light footer. Campaign photos are supplied separately into `public/images/campaign`; until then development and preview show labelled placeholders and production shows neutral frames.

Phase 6A, later changes (ADR-035 and ADR-036; no migration): a real 404 for unknown product URLs; a redesigned home page; a demo storefront (sample catalogue, bag, wishlist, search and a sample checkout) limited to development and preview; WebP campaign photographs and full-width collection banners. The editorial selection and styling sections and the SVG artwork mentioned in the S2 notes above are not part of the current storefront.

## Command Center

Stage 1, staff access and the panel's shell (ADR-037; approved 2026-11-30; no migration, no dependency): staff sign-in and sign-out, session renewal, one merged permission catalog with `identity:sync` (this fixes the owner role losing catalog permissions), an audit port for the other modules, security headers for the admin, and a bilingual panel whose menu follows the user's permissions. Its sections have no tools yet. This brings the identity part of 2E forward; the rest of 2E is unchanged.

Still needed before the panel is public: a trusted client address behind the reverse proxy, a decision on a second factor, and a Content Security Policy with a nonce. There is also no screen or command yet to create other staff accounts or assign roles, so only the owner can use the panel; when to build these staff tools has to be decided with stage 2. Stage 2 is split into steps named CC-2A, CC-2B and so on, so they are not confused with the phases above; each needs its own approval.

CC-2A (ADR-039; approved 2026-12-03; no migration, no dependency): the admin's design system and shell, a short grace period so a page is no longer lost during session renewal, and a CI job for the signed-in browser tests. The owner approved the layout and then asked for more colour: a rounded wine side panel, colour washes on the overview cards and the store's sample products in the Products section, outside production only (ADR-040). The owner approved that look on 2026-12-07.

CC-3 (ADR-041): store management. 3A the store's structure (categories, brands, colours, sizes) is built; 3B products with variants, prices and stock is built (ADR-042, migration 0004); 3C image upload is built (ADR-043, `sharp`); 3D discounts are built (ADR-044, migration 0005); 3E the storefront on real prices, stock, discounts and pictures is built (ADR-045, no migration); 3F staff, roles and the activity log are built (ADR-046, no migration). Changing one's own password is built too (ADR-046). Product, price, stock and discount changes are written to the activity log (ADR-047). Next, small but important: resetting another person's password. A real bag, checkout and orders paid by card-to-card transfer are built (ADR-048, migration 0006). Text messages (Kavenegar) confirm shoppers' mobile numbers and tell the owner about reported payments (ADR-049, migration 0007); shoppers sign in with a texted code and see their orders (ADR-050, migration 0008); addresses, profiles and consent are still to come. Still missing: a payment gateway, messages to shoppers, refunds and returns, discount codes at checkout, and search over real products. Left over from 3C: deleting unused pictures, replacing a picture in place, reusing an uploaded picture on another product.
