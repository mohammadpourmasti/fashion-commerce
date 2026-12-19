# Development Guide

## Prerequisites

| Tool | Required | Verified on this machine |
| --- | --- | --- |
| Node.js | ≥ 20.9 | 24.19.0 |
| npm | ≥ 10 | 11.17.0 |
| Git | any recent | 2.55.0 |
| Docker | local PostgreSQL and image builds (not needed for `dev`, tests or `build`) | 29.6.2 CLI; daemon (Docker Desktop) must be running |

## Getting started

```bash
npm install
cp .env.example .env.local     # optional for now; defaults cover dev
npm run dev                    # http://localhost:3000 → redirects to /fa or /en
```

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (includes module-boundary rule) |
| `npm run typecheck` | Generate route types, then `tsc --noEmit` |
| `npm test` | Unit tests once (Vitest) |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:db` | Integration tests against real PostgreSQL (needs `TEST_DATABASE_URL`, see "Database tooling") |
| `npm run db:check` | Static migration policy check (no database needed) |
| `npm run db:status` / `db:migrate` / `db:migrate:down` | Migration CLI (needs `MIGRATION_DATABASE_URL` or `DATABASE_URL`) |
| `npm run db:generate` | `drizzle-kit` drafts SQL into git-ignored `drizzle/_generated/` for review |
| `npm run identity:create-admin` | Create the first owner (interactive) and synchronise permissions and roles; see "Identity & access" |
| `npm run identity:sync` | Make the database's permissions and system roles match the code; run after a deployment that changes them |
| `npm run test:e2e` | Playwright end-to-end tests against the production build (run `npm run build` first) |
| `npm run test:e2e:admin` | Signed-in admin browser tests on a throwaway database (needs `TEST_DATABASE_URL` and a build) |
| `npm run check:demo-leak` | Scans the browser-reachable files of the last build (`.next/static` and the prerendered `.next/server/app` output) for sample-catalogue data (ADR-036); pass a URL (`npx tsx scripts/check-demo-leak.ts http://localhost:3100`) to also check a running `next start` of that build |
| `npm run check` | lint + typecheck + unit tests + `db:check` + build + `check:demo-leak` — run before every commit |

## Next.js version note

This project uses Next.js 16.4. Several conventions differ from older
versions (`proxy.ts` instead of `middleware.ts`, `retry` in error boundaries,
`next/root-params`, Cache Components). Read the bundled docs in
`node_modules/next/dist/docs/` before using an unfamiliar API.

## Conventions

### Code placement

- **Routes (`src/app`)** stay thin: read params, call a module, render.
- **Business logic** lives in `src/modules/<name>`, exposed only via `index.ts`.
- **Shared code** (`src/shared`) must be domain-agnostic. If it mentions
  products, orders or customers, it belongs in a module.
- Route-private components go in `_components/` next to the route.

### Module rules

- Import modules as `@/modules/<name>` only (ESLint enforces).
- Before importing another module, add it to your module's `dependsOn`.
- Never query another module's tables.
- When adding a module: create `src/modules/<name>/index.ts`, add the name to
  `moduleNames` in `src/shared/kernel/module.ts`, register it in
  `src/modules/registry.ts`, and update `docs/ARCHITECTURE.md`.

### TypeScript

- Strict mode with `noUncheckedIndexedAccess`; handle `undefined` from index
  access rather than using `!`.
- Use `import type` for type-only imports (lint-enforced).
- Validate all external input (forms, params, webhooks, env) with Zod.

### Internationalization

- Never hard-code user-facing strings in components; add them to
  `src/shared/i18n/dictionaries/en.ts`, then `fa.ts` (typecheck fails otherwise).
- Server Components: `await getDictionary()` / `await getLocale()` from
  `@/shared/i18n/server`.
- Client Components: receive strings as props, or use the static
  `dictionaries` map with the locale from `useParams()` (as in `error.tsx`).
- Use logical utilities only: `ms-*`/`me-*`, `ps-*`/`pe-*`, `start-*`/`end-*`,
  `border-s`/`border-e`, `text-start`. Avoid `ml-*`, `pr-*`, `left-*`, `text-left`.
- Format numbers, dates and money with `Intl` using `localeMeta[locale].intl`
  — Persian gets Persian digits automatically.
- Do not apply letter-spacing to Persian text (it breaks letter joining); the
  `tracking-*` tokens are already reset under `:lang(fa)`.
- Wrap embedded LTR fragments (SKUs, codes, emails) in `dir="ltr"`.
- Link to another language with `LocaleSwitcher` or a plain `<a>`, never with
  `next/link` or the router: a client navigation changes the page but does not
  save the language. Do not save it with `document.cookie` either (ADR-038).

### Money

- Use `money()`, `addMoney()`, `formatMoney()` from `@/shared/money/money`.
- Amounts are integers in minor units. Never use floats for prices.

## Design system

The Command Center uses the same tokens. Its shell and building blocks are in
`src/app/(admin)/[locale]/admin/_components` (`admin-frame`, `admin-sidebar`,
`admin-ui`); use them for new admin screens (ADR-039). The wine side panel and the overview's
colour washes are `.admin-rail` and `.admin-wash` in `globals.css`; the Products
section shows the demo catalogue where the demo storefront is allowed (ADR-040).

Tokens live in `src/app/globals.css` (`@theme`). Tailwind's default colour
palette is removed — only brand tokens are available.

### Colour

| Token | Hex | Use |
| --- | --- | --- |
| `ivory` / `canvas` | #F4EEE5 | Page background (Warm Ivory) |
| `sand` | #E8DCCB | Panels, image frames, borders |
| `white` / `surface` | #FFFFFF | Cards, inputs, overlays |
| `espresso` / `ink` | #302321 | Text (13.1:1 on ivory) |
| `espresso-soft` | #4A3A36 | Hover on espresso |
| `wine` | #6B252D | Deep Wine: footer brand name and headings, link hover (9.5:1 on ivory) |
| `wine-deep` | #561D24 | Hover on wine; ivory text only |
| `stone-ink` / `muted` | #675850 | Small secondary text (5.9:1 on ivory, 5.0:1 on sand) |
| `stone` | #85766C | Large text, icons, indices (3.8:1) |
| `line` | #D9CCB9 | Hairline borders and rules |
| `plum` | #75445F | Royal Plum: secondary signature colour, currently only a small footer detail (6.6:1 on ivory; ivory text on it 6.6:1) |
| `plum-deep` | #5F3650 | Hover on plum; ivory text only |
| `champagne` / `accent` | #B69A70 | Thin rules and details on light grounds (2.3:1); text only on espresso (5.7:1) |
| `champagne-soft` | #EADFCA | Selection, subtle highlights |

Ivory, sand and espresso lead; wine and plum are not used as large surfaces (ADR-036). Plum is the only purple-family colour and stays muted. No colour filter is applied to campaign photos; collection banners lay a soft gradient behind their copy (`collection-banner.tsx`). `src/shared/ui/palette-contrast.test.ts` reads these tokens and fails when a pairing drops below its WCAG 2.2 AA threshold or a token other than plum turns purple (ADR-033, ADR-034).

### Campaign photography

Brand photos live in `public/images/campaign` and `public/images/editorial`, never mixed with catalogue media. Components ask for a *slot*, and `src/app/[locale]/_components/campaign-media.ts` maps each slot to a file name, which is not always the slot name (for example `hero-1` is `hero-women`). The first existing file wins, in the order `.webp`, `.avif`, `.jpg`, `.jpeg`, `.png`. Use `<CampaignImage slot=... />` rather than `next/image` directly. A missing photo renders a labelled placeholder in development and preview, and a neutral frame in production. Originals stay in `image-originals/`, which is excluded from Git and from the Docker context.

- Rendered today: `hero-1` to `hero-3`, `women`, `children`, `accessories`, `banner-women`, `banner-underwear`, `story`, `editorial-accessories` and `editorial-underwear`.
- Defined but not rendered: `edit-1` to `edit-4`, `styling-1` to `styling-3`, `editorial-women` and `editorial-kids`. The file mapped to `edit-2` does not exist.
- `children` is used only by the children card on the home page. The children collection banner and the children "other collections" tile use `hero-2`.
- Framing is set per use with `object-position` classes in the components, so check every use when a photo is replaced.

### Motion

Animate only `transform` and `opacity`. Classes in `globals.css`: `reveal`, `art-zoom`, `draw-rule`, `tile-reveal`, `hero-*`, `panel`, `swipe-row`, and the scroll-linked `parallax` and `rise-in` (progressive enhancement). Everything must respect `prefers-reduced-motion`; never auto-advance content without a pause control.

### Typography

- `text-display`, `text-headline`, `text-title`, `text-lead` are fluid
  (`clamp`) sizes; use `<Heading level>` rather than raw classes.
- `font-display` = Cormorant Garamond (Latin) / Vazirmatn (Persian).
- `.eyebrow` for small labels above headings.

### Principles

- Restraint: generous whitespace, hairline rules, few colours per view.
- Sharp edges; the arch is the one signature curve, reserved for imagery frames.
- Motion is slow and eased (`ease-editorial`) and disabled under
  `prefers-reduced-motion`.
- Focus is always visible (1px charcoal outline, 3px offset).
- Phone-first: 16px gutters on mobile, `max-w-page` (88rem) on desktop.

### Primitives (`@/shared/ui`)

`Container`, `Heading`, `Eyebrow`, `Rule`, `Button`, `ButtonLink`,
`buttonClasses`. Fonts are in `@/shared/ui/fonts` (server-only usage).

## Database tooling

Migrations live in `drizzle/NNNN_name/{migration.sql,down.sql}` and are applied
by our own runner, not by `drizzle-kit` (which only drafts SQL).

- Never run `db:migrate` against a database you care about without deciding to.
  Nothing runs migrations automatically.
- Up migrations: one transaction each; destructive statements need a
  `-- fc:allow-destructive: <reason>` marker; no transaction control, no `CONCURRENTLY`.
- `down.sql` must be safe: guard calls (`fc_assert_table_empty`, `fc_assert_column_empty`)
  before each `DROP`; no `DELETE`/`UPDATE`/`TRUNCATE`. Down is refused when
  `NODE_ENV=production` unless `--allow-production` is passed.
- Applied files are checksummed (SHA-256, line endings normalized). Editing an
  applied migration, or a missing or out-of-order file, fails the run.
- App role: set `DB_APP_ROLE` so migrations grant only DML to the runtime role;
  production should use a separate `MIGRATION_DATABASE_URL` owner role.
- Integration tests: set `TEST_DATABASE_URL` to an admin URL (role needs
  CREATEDB and CREATEROLE), e.g. the local Compose server with database
  `postgres`. Each test file creates and drops its own throwaway database.

## Identity & access

- Create the first owner (after `npm run db:migrate`): `npm run identity:create-admin`. It prompts for the email and the password (hidden); it never takes a password from arguments or environment variables. It also synchronises the role and permission catalog.
- `AUTH_SECRET` (at least 32 random characters) is required to build the identity service. Changing it invalidates every session.
- Other modules declare permissions in their own catalog and check them with `ctx.authorize("module:action", scope)`; they never import `@/modules/identity`.
- A module that declares permissions must be merged in `src/composition/authorization.ts` (a test checks it). Run `npm run identity:sync` at deploy time after adding permissions or roles. Never synchronise one module's catalog alone: a sync sets each role's permissions exactly, so it would strip the others from the owner (ADR-037). Every permission a sync adds to or removes from a role is audited.
- Never log a database error or its message: Drizzle's message contains the SQL and every parameter. Use `describeError` (`@/shared/db/describe-error`), and throw `OperatorError` (`@/shared/lib/operator-error`) only for fixed messages that contain no data.
- To audit a sensitive change, take an `AuditTrail` (`@/shared/kernel/audit`) from the composition root and record with the same `tx` that makes the change.

### The Command Center (`/{locale}/admin`)

- It needs `DATABASE_URL` (with migrations 0001 to 0007 applied, then `npm run identity:sync` for new permissions; uploaded pictures go to `MEDIA_DIR`, ADR-043), `AUTH_SECRET` and an owner account. Without them, sign-in says it is unavailable and the panel shows nothing.
- Text messages (ADR-049) are optional: set `SMS_PROVIDER=kavenegar` and `KAVENEGAR_API_KEY`, and create two verify templates in the Kavenegar panel named `avenoor-otp` (value `%token`) and `avenoor-order` (`%token` = order number, `%token2` = total in toman), or name yours in `KAVENEGAR_OTP_TEMPLATE` / `KAVENEGAR_ORDER_TEMPLATE`. `npm run test:e2e:admin` runs a stand-in for the service on this machine. Never put the key in code, the database or a commit.
- Open it at the address in `NEXT_PUBLIC_SITE_URL`: that address decides the cookie's name and flags and is the only origin the CSRF check accepts from browsers that do not send `Sec-Fetch-Site`.
- Every page must call `requireStaff()` itself, and each section needs an entry in `src/composition/admin-sections.ts`. Hiding a link is not access control: the module service authorizes again.
- Every Server Action in the panel goes through `runChange` (`_lib/change.ts`), which checks the origin and the live session (`authorizeStaffChange`) and turns module issues into sentences; forms use `ActionForm`. A `"use server"` file exports only actions that take a form. Stock changes only through `inventory_set_on_hand()`; the application role cannot write the stock tables (ADR-042). Renders must pass `rotate: false` to `authenticate`; only Server Actions may rotate a session or write cookies.
- Staff and the activity log (ADR-046): change roles with `identity.users.setRoles` (one transaction, keeps the last owner), read the log with `identity.auditLog.list`. A new kind of audit event needs a sentence in `admin.audit.types` in both dictionaries, and a new role a name and hint in `admin.staff.roleNames`.
- The shop reads prices and stock through the public `createStorefrontPrices` and `createStorefrontStock` (ADR-045), joined with the catalog in `src/composition/shop-offers.ts`; never use the panel's permissioned services for the shop. A collection page (`women`, `children`, `accessories`, `underwear`) lists the category with the matching key (`women`, `kids`, `accessories`, `underwear`): make one by choosing "Shown in the store as" when adding a top-level category. The sample catalogue gives way as soon as one real product is published.
- Keep the panel and the sign-in page under separate root layouts (`(panel)` and `(sign-in)`), and never use `"use cache"` for signed-in data (ADR-037).

## Catalog schema

- Write a product and its primary `product_categories` row in the same transaction: the membership foreign key and the axis-position trigger are checked at commit.
- A product's `axis_count` and axes are frozen once it has variants; add values to the existing axes instead.
- The app role cannot delete products, variants, attributes, attribute values, categories, brands or media assets — archive or discontinue them.
- Constraint errors: a bad reference is `23503`; deleting or re-keying a row that is still referenced through a RESTRICT foreign key is `23001`.
- A module's integration tests that exercise its own down migration pin `migrateUp` with `to: <its migration number>`, so a later module's migration is never the one reverted.
- Catalog services (`createCatalog` from `@/modules/catalog`) take a `RequestContext`; they throw `AuthorizationError` when a permission is missing and return `Validation` issues for everything else. Writes need `catalog:taxonomy.manage`, admin reads `catalog:products.read`.
- Product writes need the `version` the caller last read (`expectedVersion`); handle `version_conflict` by reloading. Variant-axis edits (`setAxes`, `offerValues`, `withdrawValues`) need it too; variant `create`, `updateBarcode` and `discontinue` lock the product and bump its version without one. Variant SKUs never change. Publishing is `catalog.publication.publish` / `unpublish` (`catalog:products.publish`, `expectedVersion`); the storefront reads are `catalog.storefront`, which needs no permission and shows only published data. Product images are one full-set write (`catalog.media.setProductImages`, with `expectedVersion`); media assets are insert-only and never deleted.
- Use `pgErrorCode` / `pgErrorConstraint` from `@/shared/db/errors` to inspect database errors: Drizzle wraps them in `DrizzleQueryError`, and these helpers follow the `cause`.
- Catalog outbox events say *that* something changed (IDs only); they are not an audit trail. Taxonomy edits are last-write-wins for now (ADR-027): do not build UI that assumes conflict detection.
- Catalog domain rules (`src/modules/catalog/domain`) return `Validation` results instead of throwing. When a CHECK constraint in a catalog migration changes, update the matching domain pattern; `catalog-domain.int.test.ts` fails if they disagree.

## Environments: development, preview, production

`APP_ENV` is `development`, `preview` or `production` (ADR-032). Unset means `production` in a
production build and `development` otherwise, so a forgotten variable can never open a gate or
relax a rule. The rules live in `src/config/app-env.ts` and are applied by `getServerEnv()` at
boot (`src/instrumentation.ts`): an inconsistent combination refuses to start.

- **Preview** (`APP_ENV=preview`) is a private copy for showing work to the client. It needs
  `PREVIEW_BASIC_AUTH_USER` and `PREVIEW_BASIC_AUTH_PASSWORD` (16 to 128 characters) and its own
  database whose name contains `preview` (for example `fashion_commerce_preview`). The reverse
  proxy (`deploy/preview/Caddyfile`, a template) and `src/proxy.ts` both require the credentials
  for every request, pages, API routes and static assets alike, and every response carries
  `X-Robots-Tag: noindex`. The app must only be reachable through the reverse proxy, over HTTPS.
- **Production** refuses to boot when any `PREVIEW_*` variable is set, when `APP_ENV=development`,
  or when a database name contains `preview`.
- The preview starts with empty states only: no products, attributes or other demo data are ever
  created for it. Real catalog data goes through the catalog services.
- To try the gate locally: `APP_ENV=preview PREVIEW_BASIC_AUTH_USER=client PREVIEW_BASIC_AUTH_PASSWORD=<16+ chars> npm run dev`.

## Environment variables

See `.env.example`. All variables are validated in `src/config/env.ts`; the
server fails to start with a clear message if any are invalid. Never commit
`.env.local` or any real secret; `.env.example` holds only placeholders and the
throwaway local-PostgreSQL development URL.

## Testing

### Unit tests (Vitest)

- Files live next to the code as `*.test.ts` under `src/`; run with `npm test`.
- Node environment, `@/` alias configured in `vitest.config.mts`. No DOM
  environment is installed — add one only when component tests need it.
- `src/config/env.ts` validates at import time, so env tests stub variables
  with `vi.stubEnv`, call `vi.resetModules()` and `import()` it fresh (see
  `src/config/env.test.ts`).
- `src/modules/registry.test.ts` fails if the module graph gains a cycle or a
  duplicate-owned aggregate.

### End-to-end tests (Playwright)

- Specs live in `e2e/` and run in Chromium against the **production build**
  (`next start` on port 3100, started by Playwright), so run `npm run build`
  first. Playwright always starts its own server and never reuses one, so it
  cannot test a stale build; if port 3100 is busy the run fails — stop the old
  process or set `E2E_PORT`.
- Install the browser once: `npx playwright install chromium`. If the download
  fails (for example HTTP 403 from the browser CDN in some regions), use an
  installed Google Chrome instead: set `PLAYWRIGHT_CHANNEL=chrome` (PowerShell:
  `$env:PLAYWRIGHT_CHANNEL = "chrome"`) before `npm run test:e2e`. This was
  verified on Windows: all executed e2e tests passed with installed Chrome.
- Copy and assertions come from the real dictionaries, so wording changes do
  not break tests.
- `PLAYWRIGHT_CHANNEL=chrome` uses an installed Chrome instead of the bundled
  Chromium; `E2E_PORT` changes the port.
- `e2e/admin.spec.ts` signs in for real only when `E2E_OWNER_EMAIL`,
  `E2E_EDITOR_EMAIL` (a `catalog_editor`) and `E2E_STAFF_PASSWORD` (the password
  of both) are set, together with `DATABASE_URL` and `AUTH_SECRET` for the
  server. Use a throwaway database with throwaway accounts, never real ones:
  traces of failed tests can contain the password. Without these variables the
  group is skipped and the fail-closed tests run instead.
- The easiest way to run that group is `npm run test:e2e:admin` (after
  `npm run build`, with `TEST_DATABASE_URL` set). It creates a throwaway
  database and accounts, runs `admin.spec.ts` and removes them again (ADR-039).
  Set `TEST_DATABASE_URL` in the shell; the script does not read `.env.local`.
  If you interrupt it, its `fc_test_*` database and `fc_app_*` role stay.
- The two localized-404 tests are `test.fixme`: `app/[locale]/not-found.tsx`
  renders only when a route under `[locale]` calls `notFound()`, which nothing
  does yet. Unknown URLs currently show the global bilingual 404 (tested).
  Enable them with the first dynamic route (catalog).

### CI

`.github/workflows/ci.yml` runs on pushes to `main`/`master` and on pull
requests: `npm ci` → lint → typecheck → unit tests → `db:check` → production
build → demo-catalogue leak scan (`check:demo-leak`, ADR-036) → Playwright;
separate jobs run the PostgreSQL integration tests (`test:db`), the signed-in
admin browser tests (`test:e2e:admin`) and `docker build`. The leak scan fails the job if sample-catalogue data appears in
the build's browser-reachable output. Playwright runs after the build because
it serves that build. The build downloads Google Fonts (ADR-005), so runners
need network access.

## Local database

```bash
docker compose up -d      # PostgreSQL 18, bound to 127.0.0.1:5432
docker compose ps         # wait until the service is "healthy"
docker compose down       # stop; data persists in the postgres-data volume
docker compose down -v    # stop and delete all local data
```

- The development credentials in `docker-compose.yml` and `.env.example`
  (`fashion` / `fashion_dev_only`) are throwaway values. Never use them for
  anything shared, staging or production.
- Override user, password, database name or port with a git-ignored `.env`
  next to `docker-compose.yml` (`POSTGRES_USER`, `POSTGRES_PASSWORD`,
  `POSTGRES_DB`, `POSTGRES_PORT`), and keep `DATABASE_URL` in `.env.local`
  in sync.
- The image tag is pinned (`postgres:18.6-alpine`, a published tag in Docker's
  official-images manifest). Bump it deliberately; PostgreSQL 18 images keep
  data under `/var/lib/postgresql`, which is where the volume is mounted.
- The running application does not use the database yet: phase 2A added the data
  foundation and phase 2B the identity service layer, but no route calls them (see "Database tooling").

## Production image

```bash
docker build -t fashion-commerce \
  --build-arg NEXT_PUBLIC_SITE_URL=https://example.com .
docker run --rm -p 3000:3000 --env-file .env.production fashion-commerce
```

- Multi-stage `Dockerfile`: `npm ci` → `next build` with
  `NEXT_OUTPUT=standalone` → minimal runtime image running `node server.js`
  as the non-root user `1001:1001` (numeric, so Kubernetes `runAsNonRoot` can
  verify it), with a `wget` healthcheck on `/fa`.
- `output: "standalone"` is opt-in through `NEXT_OUTPUT=standalone` (set by the
  Dockerfile) so normal builds and `next start` are unchanged.
- `NEXT_PUBLIC_*` values are inlined at build time (use `--build-arg`); server
  secrets are never baked into the image — pass them at run time.
- The build needs outbound network for Google Fonts (ADR-005).
- Verified on Windows (Docker Desktop): the image builds, the application
  container reaches Healthy, and `GET /fa` returns HTTP 200.
