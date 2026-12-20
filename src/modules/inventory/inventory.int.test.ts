import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog } from "@/modules/catalog";
import { COMMERCE_PERMISSIONS, createPricing, type Pricing } from "@/modules/commerce";
import { createPool } from "@/shared/db/client";
import { migrateDown, migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { AuthorizationError, createRequestContext, type Permission, type RequestContext } from "@/shared/kernel/authorization";

import { createInventory, type Inventory } from "./application/stock";
import { INVENTORY_PERMISSIONS } from "./domain/permissions";

// Migration 0004 (ADR-019, ADR-042): stock through inventory_set_on_hand() only, and variant prices.

let db: TestDatabase;
let appPool: Pool;
let inventory: Inventory;
let pricing: Pricing;
let variantId: string;
let otherVariantId: string;

const ctxWith = (permissions: readonly string[]): RequestContext => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "0190c1a0-0000-7000-8000-000000000001", sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p: Permission) => allowed.has(p) } });
};
const owner = () => ctxWith([...Object.values(CATALOG_PERMISSIONS), ...Object.values(INVENTORY_PERMISSIONS), ...Object.values(COMMERCE_PERMISSIONS)]);

function ok<T>(result: { ok: true; value: T } | { ok: false; issues: readonly unknown[] }): T {
  if (!result.ok) throw new Error(`expected success, got ${JSON.stringify(result.issues)}`);
  return result.value;
}

beforeEach(async () => {
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  inventory = createInventory({ pool: appPool });
  pricing = createPricing({ pool: appPool });
  const catalog = createCatalog({ pool: appPool });
  const category = ok(await catalog.categories.create(owner(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] })).categoryId;
  const productId = ok(await catalog.products.create(owner(), { primaryCategoryId: category, translations: [{ locale: "fa", name: "پالتو" }] })).productId;
  const made = ok(await catalog.variants.create(owner(), { productId, variants: [{ sku: "COAT-ONE", values: [] }] }));
  variantId = made.variants[0]!.variantId;
  const second = ok(await catalog.products.create(owner(), { primaryCategoryId: category, translations: [{ locale: "fa", name: "کیف" }] })).productId;
  otherVariantId = ok(await catalog.variants.create(owner(), { productId: second, variants: [{ sku: "BAG-ONE", values: [] }] })).variants[0]!.variantId;
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const rows = async (sql: string, params: unknown[] = []) => (await db.pool.query(sql, params)).rows;

describe("stock", () => {
  it("records each count as one movement and keeps the level equal to the ledger", async () => {
    expect(await inventory.onHand(owner(), [variantId, otherVariantId])).toEqual(new Map([[variantId, 0], [otherVariantId, 0]]));
    expect(ok(await inventory.setOnHand(owner(), { variantId, quantity: 12, requestId: "request-0001" }))).toEqual({ onHand: 12 });
    expect(ok(await inventory.setOnHand(owner(), { variantId, quantity: 7, requestId: "request-0002" }))).toEqual({ onHand: 7 });
    expect((await inventory.onHand(owner(), [variantId])).get(variantId)).toBe(7);
    const movements = await rows("SELECT kind, delta_on_hand, on_hand_after, actor_user_id FROM stock_movements ORDER BY occurred_at, id");
    expect(movements).toEqual([
      { kind: "stocktake", delta_on_hand: 12, on_hand_after: 12, actor_user_id: "0190c1a0-0000-7000-8000-000000000001" },
      { kind: "stocktake", delta_on_hand: -5, on_hand_after: 7, actor_user_id: "0190c1a0-0000-7000-8000-000000000001" },
    ]);
    expect(await rows("SELECT sum(delta_on_hand)::int AS total FROM stock_movements")).toEqual([{ total: 7 }]);
  });

  it("changes nothing when the same request comes twice, and refuses the key for another change", async () => {
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 5, requestId: "request-same" }));
    expect(ok(await inventory.setOnHand(owner(), { variantId, quantity: 5, requestId: "request-same" }))).toEqual({ onHand: 5 });
    expect(await rows("SELECT count(*)::int AS n FROM stock_movements")).toEqual([{ n: 1 }]);
    expect(await inventory.setOnHand(owner(), { variantId, quantity: 9, requestId: "request-same" })).toEqual({ ok: false, issues: [{ code: "duplicate_request", path: "requestId" }] });
  });

  it("never overwrites a count made after the page was opened, and checks the request id", async () => {
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 10, requestId: "request-open" }));
    // Someone else counts 3 meanwhile.
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 3, requestId: "request-other", expectedOnHand: 10 }));
    // The first page still shows 10, so its change is refused and nothing is written.
    expect(await inventory.setOnHand(owner(), { variantId, quantity: 12, requestId: "request-stale", expectedOnHand: 10 })).toEqual({ ok: false, issues: [{ code: "stock_changed", path: "quantity" }] });
    expect((await inventory.onHand(owner(), [variantId])).get(variantId)).toBe(3);
    expect(await rows("SELECT count(*)::int AS n FROM stock_movements")).toEqual([{ n: 2 }]);
    for (const requestId of ["short", "x".repeat(101), "has spaces in it"]) {
      expect(await inventory.setOnHand(owner(), { variantId, quantity: 1, requestId })).toEqual({ ok: false, issues: [{ code: "invalid_request", path: "requestId" }] });
    }
  });

  it("gives one result when the same request arrives twice at the same moment", async () => {
    const results = await Promise.all([1, 2, 3].map(() => inventory.setOnHand(owner(), { variantId, quantity: 4, requestId: "request-race" })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await rows("SELECT count(*)::int AS n FROM stock_movements")).toEqual([{ n: 1 }]);
  });

  it("refuses an impossible quantity, an unknown variant, and a person without the permission", async () => {
    for (const quantity of [-1, 1.5, 1_000_001]) {
      expect(await inventory.setOnHand(owner(), { variantId, quantity, requestId: `request-q${quantity}` })).toMatchObject({ ok: false, issues: [{ code: "invalid_quantity" }] });
    }
    expect(await inventory.setOnHand(owner(), { variantId: "0190c1a0-0000-7000-8000-0000000000ff", quantity: 1, requestId: "request-unknown" })).toMatchObject({
      ok: false,
      issues: [{ code: "variant_not_found" }],
    });
    await expect(inventory.setOnHand(ctxWith([INVENTORY_PERMISSIONS.stockRead]), { variantId, quantity: 1, requestId: "request-denied" })).rejects.toBeInstanceOf(AuthorizationError);
    await expect(inventory.onHand(ctxWith([]), [variantId])).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("cannot be changed by the application role except through the function", async () => {
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 3, requestId: "request-base" }));
    for (const statement of [
      "UPDATE stock_levels SET on_hand = 100",
      "INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 50)",
      "DELETE FROM stock_levels",
      "INSERT INTO stock_movements (variant_id, location, kind, delta_on_hand, on_hand_after, idempotency_key) VALUES ($1, 'main', 'receipt', 1, 4, 'forged-0001')",
      "UPDATE stock_movements SET delta_on_hand = 100",
      "DELETE FROM stock_movements",
    ]) {
      const params = statement.includes("$1") ? [otherVariantId] : [];
      await expect(appPool.query(statement, params), statement).rejects.toMatchObject({ code: "42501" });
    }
    // Session settings change nothing either.
    await expect(appPool.query("SELECT set_config('app.role', '', false); UPDATE stock_levels SET on_hand = 100")).rejects.toMatchObject({ code: "42501" });
    expect((await inventory.onHand(owner(), [variantId])).get(variantId)).toBe(3);
  });
});

describe("prices", () => {
  it("sets and changes a variant's price, with an earlier price that must be higher", async () => {
    expect(ok(await pricing.setPrice(owner(), { variantId, amountMinor: 48_500_000, compareAtMinor: null }))).toEqual({ amountMinor: 48_500_000, compareAtMinor: null });
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 39_000_000, compareAtMinor: 48_500_000 }));
    expect(await pricing.pricesFor(owner(), [variantId, otherVariantId])).toEqual(new Map([[variantId, { amountMinor: 39_000_000, compareAtMinor: 48_500_000 }]]));
    expect(await pricing.setPrice(owner(), { variantId, amountMinor: 1000, compareAtMinor: 1000 })).toMatchObject({ ok: false, issues: [{ code: "compare_at_not_higher" }] });
    expect(await rows("SELECT count(*)::int AS n FROM outbox_events WHERE type = 'commerce.price.changed'")).toEqual([{ n: 2 }]);
  });

  it("is checked by the database too, and cannot be deleted by the application role", async () => {
    await expect(appPool.query("INSERT INTO variant_prices (variant_id, currency, amount_minor, compare_at_minor) VALUES ($1, 'IRR', 1000, 900)", [variantId])).rejects.toMatchObject({ code: "23514" });
    await expect(appPool.query("INSERT INTO variant_prices (variant_id, currency, amount_minor) VALUES ($1, 'irr', 1000)", [variantId])).rejects.toMatchObject({ code: "23514" });
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 1000, compareAtMinor: null }));
    await expect(appPool.query("DELETE FROM variant_prices")).rejects.toMatchObject({ code: "42501" });
  });

  it("refuses an unknown variant and a person without the permission", async () => {
    expect(await pricing.setPrice(owner(), { variantId: "0190c1a0-0000-7000-8000-0000000000ff", amountMinor: 1000, compareAtMinor: null })).toMatchObject({ ok: false, issues: [{ code: "variant_not_found" }] });
    await expect(pricing.setPrice(ctxWith([COMMERCE_PERMISSIONS.pricesRead]), { variantId, amountMinor: 1000, compareAtMinor: null })).rejects.toBeInstanceOf(AuthorizationError);
  });
});

describe("migration 0004", () => {
  it("goes down and up again while empty, and refuses to go down once stock exists", async () => {
    const empty = await createTestDatabase();
    try {
      await migrateUp(empty.pool, { directory: REAL_MIGRATIONS, appRole: empty.appRole });
      expect(await migrateDown(empty.pool, { directory: REAL_MIGRATIONS, steps: 5, production: false })).toEqual({ reverted: ["0008_customers", "0007_phone_checks", "0006_orders", "0005_discounts", "0004_pricing_inventory"] });
      expect((await empty.pool.query("SELECT to_regclass('public.stock_levels') AS t")).rows[0].t).toBeNull();
      await migrateUp(empty.pool, { directory: REAL_MIGRATIONS, appRole: empty.appRole });
    } finally {
      await empty.cleanup();
    }
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 1, requestId: "request-keep" }));
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 5, production: false })).rejects.toThrow();
    expect((await inventory.onHand(owner(), [variantId])).get(variantId)).toBe(1);
  });
});
