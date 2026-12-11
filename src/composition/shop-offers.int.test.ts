import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog, type Catalog } from "@/modules/catalog";
import { COMMERCE_PERMISSIONS, createDiscounts, createPricing, createStorefrontPrices, type DiscountInput, type Discounts, type Pricing, type StorefrontPrices } from "@/modules/commerce";
import { createInventory, createStorefrontStock, INVENTORY_PERMISSIONS, LOW_STOCK_AT, type Inventory, type StorefrontStock } from "@/modules/inventory";
import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { createRequestContext, type Permission } from "@/shared/kernel/authorization";

// ADR-045: what the shop may show about prices, discounts and stock, read with no permission as the
// least-privilege application role, against the data the panel's own services wrote.

let db: TestDatabase;
let appPool: Pool;
let catalog: Catalog;
let pricing: Pricing;
let discounts: Discounts;
let inventory: Inventory;
let prices: StorefrontPrices;
let stock: StorefrontStock;
let clock: Date;

const ctxWith = (permissions: readonly string[]) => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "0190c1a0-0000-7000-8000-000000000001", sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p: Permission) => allowed.has(p) } });
};
const owner = () => ctxWith([...Object.values(CATALOG_PERMISSIONS), ...Object.values(INVENTORY_PERMISSIONS), ...Object.values(COMMERCE_PERMISSIONS)]);
function ok<T>(result: { ok: true; value: T } | { ok: false; issues: readonly unknown[] }): T {
  if (!result.ok) throw new Error(`expected success, got ${JSON.stringify(result.issues)}`);
  return result.value;
}
const rule = (extra: Partial<DiscountInput> = {}): DiscountInput => ({ name: "Winter", code: null, kind: "percent", value: 10, scope: "all", targetId: null, startsAt: null, endsAt: null, ...extra });

let productId: string;
let variantId: string;
let parentId: string;
let childId: string;
let otherCategory: string;

beforeEach(async () => {
  clock = new Date("2030-06-15T12:00:00Z");
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  catalog = createCatalog({ pool: appPool });
  pricing = createPricing({ pool: appPool });
  discounts = createDiscounts({ pool: appPool });
  inventory = createInventory({ pool: appPool });
  prices = createStorefrontPrices({ pool: appPool, now: () => clock });
  stock = createStorefrontStock({ pool: appPool });
  parentId = ok(await catalog.categories.create(owner(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] })).categoryId;
  childId = ok(await catalog.categories.create(owner(), { key: "women-coats", parentId, translations: [{ locale: "fa", name: "پالتو" }] })).categoryId;
  otherCategory = ok(await catalog.categories.create(owner(), { key: "kids", translations: [{ locale: "fa", name: "کودکان" }] })).categoryId;
  productId = ok(await catalog.products.create(owner(), { primaryCategoryId: childId, translations: [{ locale: "fa", name: "پالتو" }] })).productId;
  variantId = ok(await catalog.variants.create(owner(), { productId, variants: [{ sku: "COAT-ONE", values: [] }] })).variants[0]!.variantId;
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const request = (categoryIds: readonly string[] = [childId, parentId]) => [{ productId, categoryIds, variantIds: [variantId] }];

describe("shop prices", () => {
  it("leaves out a combination that has no price", async () => {
    expect((await prices.quote(request())).size).toBe(0);
    expect((await prices.quote([])).size).toBe(0);
  });

  it("gives the price, and the owner's earlier price crossed out", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 48_500_000, compareAtMinor: 55_000_000 }));
    expect((await prices.quote(request())).get(variantId)).toEqual({ amountMinor: 48_500_000, wasMinor: 55_000_000, discountName: null });
  });

  it("applies the best running discount, and crosses out the price it started from", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 48_500_000, compareAtMinor: null }));
    ok(await discounts.create(owner(), rule({ name: "Ten", value: 10 })));
    ok(await discounts.create(owner(), rule({ name: "Twenty", value: 20, scope: "product", targetId: productId })));
    ok(await discounts.create(owner(), rule({ name: "Elsewhere", value: 50, scope: "category", targetId: otherCategory })));
    expect((await prices.quote(request())).get(variantId)).toEqual({ amountMinor: 38_800_000, wasMinor: 48_500_000, discountName: "Twenty" });
  });

  it("applies a category discount to a product in one of its subcategories", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 10_000_000, compareAtMinor: null }));
    ok(await discounts.create(owner(), rule({ name: "Women", value: 30, scope: "category", targetId: parentId })));
    expect((await prices.quote(request())).get(variantId)?.discountName).toBe("Women");
    expect((await prices.quote(request([otherCategory]))).get(variantId)?.discountName).toBeNull();
  });

  it("never applies a paused, not yet started or finished discount, nor one that needs a code", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 10_000_000, compareAtMinor: null }));
    const paused = ok(await discounts.create(owner(), rule({ name: "Paused", value: 50 }))).id;
    ok(await discounts.setStatus(owner(), { id: paused, status: "paused" }));
    ok(await discounts.create(owner(), rule({ name: "Later", value: 50, startsAt: new Date("2030-07-01T00:00:00Z") })));
    ok(await discounts.create(owner(), rule({ name: "Over", value: 50, endsAt: new Date("2030-06-15T12:00:00Z") }))); // the end is exclusive
    ok(await discounts.create(owner(), rule({ name: "Code", value: 50, code: "SECRET" })));
    expect((await prices.quote(request())).get(variantId)).toEqual({ amountMinor: 10_000_000, wasMinor: null, discountName: null });
    ok(await discounts.create(owner(), rule({ name: "Now", value: 10, startsAt: new Date("2030-06-15T12:00:00Z"), endsAt: new Date("2030-06-16T00:00:00Z") })));
    expect((await prices.quote(request())).get(variantId)).toMatchObject({ amountMinor: 9_000_000, discountName: "Now" });
  });

  it("needs no permission, and the application role cannot change a price through it", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 1_000_000, compareAtMinor: null }));
    expect((await prices.quote(request())).get(variantId)?.amountMinor).toBe(1_000_000);
    expect(Object.keys(prices)).toEqual(["quote"]);
  });
});

describe("shop stock", () => {
  const set = async (quantity: number) => ok(await inventory.setOnHand(owner(), { variantId, quantity, requestId: `request-${quantity}-${Math.random().toString(16).slice(2)}` }));

  it("says out of stock for a combination that was never counted, and for an unknown one", async () => {
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "out" });
    expect((await stock.availability([])).size).toBe(0);
  });

  it("says in stock, shows how many are left only at the low line, and says out at zero", async () => {
    await set(40);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "in_stock" });
    await set(LOW_STOCK_AT + 1);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "in_stock" });
    await set(LOW_STOCK_AT);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "low", left: LOW_STOCK_AT });
    await set(0);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "out" });
  });

  it("subtracts what is reserved, and never goes below zero", async () => {
    await set(5);
    await db.pool.query("UPDATE stock_levels SET reserved = 3 WHERE variant_id = $1", [variantId]);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "low", left: 2 });
    await db.pool.query("UPDATE stock_levels SET reserved = 5 WHERE variant_id = $1", [variantId]);
    expect((await stock.availability([variantId])).get(variantId)).toEqual({ state: "out" });
  });
});
