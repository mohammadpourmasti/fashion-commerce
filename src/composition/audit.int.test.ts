import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog, type Catalog } from "@/modules/catalog";
import { COMMERCE_PERMISSIONS, createDiscounts, createPricing, type DiscountInput, type Discounts, type Pricing } from "@/modules/commerce";
import { createIdentity } from "@/modules/identity";
import { createInventory, INVENTORY_PERMISSIONS, type Inventory } from "@/modules/inventory";
import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import type { AuditTrail } from "@/shared/kernel/audit";
import { createRequestContext, type Permission } from "@/shared/kernel/authorization";

import { withProductLabels } from "./audit";

// ADR-047: every change to a product, a price, the stock or a discount leaves a record in the
// transaction that makes it, written by the least-privilege application role.

const ACTOR = "0190c1a0-0000-7000-8000-000000000001";

let db: TestDatabase;
let appPool: Pool;
let catalog: Catalog;
let pricing: Pricing;
let inventory: Inventory;
let discounts: Discounts;
let trail: AuditTrail;

const ctxWith = (permissions: readonly string[]) => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: ACTOR, sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p: Permission) => allowed.has(p) } });
};
const owner = () => ctxWith([...Object.values(CATALOG_PERMISSIONS), ...Object.values(INVENTORY_PERMISSIONS), ...Object.values(COMMERCE_PERMISSIONS)]);
function ok<T>(result: { ok: true; value: T } | { ok: false; issues: readonly unknown[] }): T {
  if (!result.ok) throw new Error(`expected success, got ${JSON.stringify(result.issues)}`);
  return result.value;
}
const rule = (extra: Partial<DiscountInput> = {}): DiscountInput => ({ name: "Winter", code: null, kind: "percent", value: 10, scope: "all", targetId: null, startsAt: null, endsAt: null, ...extra });

interface Row {
  type: string;
  actor_id: string;
  subject_type: string;
  subject_id: string;
  outcome: string;
  metadata: Record<string, unknown>;
}
const records = async (): Promise<Row[]> => (await db.pool.query<Row>("SELECT type, actor_id, subject_type, subject_id, outcome, metadata FROM audit_events ORDER BY occurred_at, id")).rows;
const since = async (start: number) => (await records()).slice(start);

let categoryId: string;
let productId: string;
let variantId: string;

beforeEach(async () => {
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  const identity = createIdentity({ pool: appPool, authSecret: "integration-test-secret-0123456789abcdef", siteUrl: "https://shop.example.com" });
  trail = withProductLabels(() => identity.audit);
  catalog = createCatalog({ pool: appPool, audit: trail });
  pricing = createPricing({ pool: appPool, audit: trail });
  inventory = createInventory({ pool: appPool, audit: trail });
  discounts = createDiscounts({ pool: appPool, audit: trail });
  categoryId = ok(await catalog.categories.create(owner(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] })).categoryId;
  productId = ok(await catalog.products.create(owner(), { primaryCategoryId: categoryId, translations: [{ locale: "fa", name: "پالتو" }, { locale: "en", name: "Coat" }] })).productId;
  variantId = ok(await catalog.variants.create(owner(), { productId, variants: [{ sku: "COAT-ONE", values: [] }] })).variants[0]!.variantId;
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

describe("product changes", () => {
  it("records who did what to which product, by the name it had then", async () => {
    const names = { nameFa: "پالتو", nameEn: "Coat" };
    expect(await records()).toEqual([
      { type: "catalog.product.create", actor_id: ACTOR, subject_type: "product", subject_id: productId, outcome: "success", metadata: names },
      { type: "catalog.product.variants.add", actor_id: ACTOR, subject_type: "product", subject_id: productId, outcome: "success", metadata: { ...names, count: 1 } },
    ]);
    const version = ok(await catalog.products.get(owner(), { productId })).version;
    const updated = ok(await catalog.products.update(owner(), { productId, expectedVersion: version, translations: [{ locale: "fa", name: "بارانی" }] }));
    const archived = ok(await catalog.products.archive(owner(), { productId, expectedVersion: updated.version }));
    ok(await catalog.products.restore(owner(), { productId, expectedVersion: archived.version }));
    ok(await catalog.variants.updateBarcode(owner(), { variantId, barcode: "4006381333931" }));
    ok(await catalog.variants.discontinue(owner(), { variantId }));
    expect((await since(2)).map((r) => [r.type, r.metadata.nameFa, r.metadata.sku])).toEqual([
      ["catalog.product.update", "بارانی", undefined],
      ["catalog.product.archive", "بارانی", undefined],
      ["catalog.product.restore", "بارانی", undefined],
      ["catalog.variant.barcode", "بارانی", "COAT-ONE"],
      ["catalog.variant.discontinue", "بارانی", "COAT-ONE"],
    ]);
  });

  it("saves a product whose name has an emoji where the record cuts it", async () => {
    const name = `${"a".repeat(119)}😀 ${"b".repeat(20)}`;
    const made = ok(await catalog.products.create(owner(), { primaryCategoryId: categoryId, translations: [{ locale: "fa", name }] }));
    const [record] = await since(2);
    expect(record?.subject_id).toBe(made.productId);
    expect(record?.metadata.nameFa).toBe(`${"a".repeat(119)}😀`);
  });

  it("records pictures, publishing and choices, and a picture save that changes nothing does not count", async () => {
    const assetId = ok(await catalog.media.registerAsset(owner(), { storageKey: "products/coat.jpg", contentType: "image/jpeg", byteSize: 1000, width: 100, height: 100, sha256: "c".repeat(64) })).assetId;
    const version = ok(await catalog.products.get(owner(), { productId })).version;
    const images = [{ assetId, view: "front" }];
    const pictured = ok(await catalog.media.setProductImages(owner(), { productId, expectedVersion: version, images }));
    ok(await catalog.media.setProductImages(owner(), { productId, expectedVersion: pictured.version, images }));
    const published = ok(await catalog.publication.publish(owner(), { productId, expectedVersion: pictured.version }));
    ok(await catalog.publication.unpublish(owner(), { productId, expectedVersion: published.version }));
    expect((await since(2)).map((r) => r.type)).toEqual(["catalog.product.images", "catalog.product.publish", "catalog.product.unpublish"]);

    const colour = ok(await catalog.attributes.create(owner(), { key: "color", usage: "variant_axis", valueType: "select", axisKind: "color", translations: [{ locale: "fa", name: "رنگ" }] })).attributeId;
    const camel = ok(await catalog.attributes.createValue(owner(), { attributeId: colour, key: "camel", translations: [{ locale: "fa", name: "شتری" }] })).valueId;
    const scarf = ok(await catalog.products.create(owner(), { primaryCategoryId: categoryId, translations: [{ locale: "fa", name: "شال" }] }));
    const axes = ok(await catalog.variants.setAxes(owner(), { productId: scarf.productId, expectedVersion: scarf.version, attributeIds: [colour] }));
    const offered = ok(await catalog.variants.offerValues(owner(), { productId: scarf.productId, expectedVersion: axes.version, attributeId: colour, valueIds: [camel] }));
    ok(await catalog.variants.withdrawValues(owner(), { productId: scarf.productId, expectedVersion: offered.version, attributeId: colour, valueIds: [camel] }));
    expect((await since(5)).map((r) => [r.type, r.metadata.count])).toEqual([
      ["catalog.product.create", undefined],
      ["catalog.product.options.change", undefined],
      ["catalog.product.options.add", 1],
      ["catalog.product.options.remove", 1],
    ]);
  });

  it("records nothing for a save that changes nothing", async () => {
    const translations = [{ locale: "fa", name: "پالتو" }, { locale: "en", name: "Coat" }];
    const version = ok(await catalog.products.get(owner(), { productId })).version;
    ok(await catalog.products.update(owner(), { productId, expectedVersion: version, translations, primaryCategoryId: categoryId, brandId: null }));
    const starts = new Date("2030-01-01T00:00:00Z");
    const { id } = ok(await discounts.create(owner(), rule({ startsAt: starts })));
    ok(await discounts.update(owner(), { ...rule({ startsAt: new Date(starts) }), id, version: 1 }));
    ok(await discounts.update(owner(), { ...rule({ startsAt: null }), id, version: 2 }));
    expect((await since(2)).map((r) => r.type)).toEqual(["commerce.discount.create", "commerce.discount.update"]);
  });

  it("records nothing for a change that was refused or changed nothing", async () => {
    await expect(catalog.products.create(ctxWith([]), { primaryCategoryId: categoryId, translations: [{ locale: "fa", name: "x" }] })).rejects.toThrow();
    expect((await catalog.products.update(owner(), { productId, expectedVersion: 999 })).ok).toBe(false);
    ok(await catalog.variants.updateBarcode(owner(), { variantId, barcode: null }));
    expect(await records()).toHaveLength(2);
  });
});

describe("price, stock and discount changes", () => {
  it("records a price with the one it replaced, and nothing when it stays the same", async () => {
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 1_000_000, compareAtMinor: null }));
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 1_000_000, compareAtMinor: null }));
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 1_000_000, compareAtMinor: 1_500_000 }));
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 900_000, compareAtMinor: 1_500_000 }));
    ok(await pricing.setPrice(owner(), { variantId, amountMinor: 800_000, compareAtMinor: null }));
    expect((await since(2)).map((r) => [r.type, r.metadata.previousAmountMinor, r.metadata.amountMinor, r.metadata.previousCompareAtMinor, r.metadata.compareAtMinor])).toEqual([
      ["commerce.price.set", null, 1_000_000, null, null],
      ["commerce.price.compare", 1_000_000, 1_000_000, null, 1_500_000],
      ["commerce.price.change", 1_000_000, 900_000, 1_500_000, 1_500_000],
      ["commerce.price.change", 900_000, 800_000, 1_500_000, null],
    ]);
  });

  it("of two first prices made at once, records the second with the first it replaced", async () => {
    await Promise.all([700_000, 600_000].map((amountMinor) => pricing.setPrice(owner(), { variantId, amountMinor, compareAtMinor: null })));
    const [first, second] = await since(2);
    expect([first?.type, second?.type]).toEqual(["commerce.price.set", "commerce.price.change"]);
    expect(second?.metadata.previousAmountMinor).toBe(first?.metadata.amountMinor);
    const stored = (await pricing.pricesFor(owner(), [variantId])).get(variantId);
    expect(stored?.amountMinor).toBe(second?.metadata.amountMinor);
  });

  it("records the stock before and after, once for a repeated request", async () => {
    const count = { variantId, quantity: 12, requestId: "request-0001" };
    ok(await inventory.setOnHand(owner(), count));
    ok(await inventory.setOnHand(owner(), count));
    ok(await inventory.setOnHand(owner(), { variantId, quantity: 7, requestId: "request-0002" }));
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 3, requestId: "request-0003", expectedOnHand: 99 })).ok).toBe(false);
    expect((await since(2)).map((r) => [r.type, r.metadata.before, r.metadata.after, r.metadata.nameEn])).toEqual([
      ["inventory.stock.set", 0, 12, "Coat"],
      ["inventory.stock.set", 12, 7, "Coat"],
    ]);
  });

  it("records a discount being added, edited, paused and resumed", async () => {
    const { id } = ok(await discounts.create(owner(), rule({ code: "SECRET" })));
    ok(await discounts.update(owner(), { ...rule({ value: 20 }), id, version: 1 }));
    ok(await discounts.setStatus(owner(), { id, status: "paused" }));
    ok(await discounts.setStatus(owner(), { id, status: "paused" }));
    ok(await discounts.setStatus(owner(), { id, status: "active" }));
    const made = await since(2);
    expect(made.map((r) => [r.type, r.subject_id, r.metadata.value])).toEqual([
      ["commerce.discount.create", id, 10],
      ["commerce.discount.update", id, 20],
      ["commerce.discount.pause", id, 20],
      ["commerce.discount.resume", id, 20],
    ]);
    // A code is what gets the discount, so it stays out of the log.
    expect(JSON.stringify(made)).not.toContain("SECRET");
  });

  it("makes no change that it cannot record", async () => {
    const broken: AuditTrail = {
      record: async () => {
        throw new Error("the log is unavailable");
      },
    };
    const unlogged = { pricing: createPricing({ pool: appPool, audit: broken }), inventory: createInventory({ pool: appPool, audit: broken }), discounts: createDiscounts({ pool: appPool, audit: broken }) };
    await expect(unlogged.pricing.setPrice(owner(), { variantId, amountMinor: 1_000_000, compareAtMinor: null })).rejects.toThrow("unavailable");
    await expect(unlogged.inventory.setOnHand(owner(), { variantId, quantity: 5, requestId: "request-0009" })).rejects.toThrow("unavailable");
    await expect(unlogged.discounts.create(owner(), rule())).rejects.toThrow("unavailable");
    expect((await pricing.pricesFor(owner(), [variantId])).size).toBe(0);
    expect((await inventory.onHand(owner(), [variantId])).get(variantId)).toBe(0);
    expect(await discounts.list(owner())).toEqual([]);
  });
});
