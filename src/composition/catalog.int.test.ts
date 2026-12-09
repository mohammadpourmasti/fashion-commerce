import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog, type Catalog } from "@/modules/catalog";
import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { createRequestContext } from "@/shared/kernel/authorization";

import { AXIS_KEYS, ensureAxis, findAxis, saveOptions } from "./catalog";

let db: TestDatabase;
let appPool: Pool;
let catalog: Catalog;

beforeEach(async () => {
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  catalog = createCatalog({ pool: appPool });
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const allowed = new Set<string>(Object.values(CATALOG_PERMISSIONS));
const manager = () =>
  createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "u-1", sessionId: "s-1" }, authorizer: { isAllowed: async (_actor, permission) => allowed.has(permission) } });
const names = { fa: "رنگ", en: "Colour" };

describe("the store's colour and size lists", () => {
  it("are made once, under a fixed key, even when two people add the first colour at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => ensureAxis(catalog, manager(), "color", names)));
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.attributeId : null)));
    expect(ids.size).toBe(1);
    const lists = (await catalog.attributes.list(manager())).filter((a) => a.axisKind === "color");
    expect(lists.map((a) => a.key)).toEqual([AXIS_KEYS.color]);
    expect((await findAxis(catalog, manager(), "color"))?.id).toBe([...ids][0]);
  });

  it("keep colours and sizes apart", async () => {
    const color = await ensureAxis(catalog, manager(), "color", names);
    const size = await ensureAxis(catalog, manager(), "size", { fa: "سایز", en: "Size" });
    expect(color.ok && size.ok && color.attributeId !== size.attributeId).toBe(true);
  });

  it("are never replaced when archived: adding to an archived list says so", async () => {
    const made = await ensureAxis(catalog, manager(), "size", { fa: "سایز", en: "Size" });
    if (!made.ok) throw new Error("not made");
    expect((await catalog.attributes.archive(manager(), { attributeId: made.attributeId })).ok).toBe(true);
    const again = await ensureAxis(catalog, manager(), "size", { fa: "سایز", en: "Size" });
    expect(again).toEqual({ ok: false, issues: [{ code: "attribute_archived", path: "kind" }] });
    expect((await catalog.attributes.list(manager())).filter((a) => a.axisKind === "size")).toHaveLength(1);
  });
});

describe("a product's colours and sizes", () => {
  async function setup() {
    const color = await ensureAxis(catalog, manager(), "color", names);
    const size = await ensureAxis(catalog, manager(), "size", { fa: "سایز", en: "Size" });
    if (!color.ok || !size.ok) throw new Error("lists");
    const value = async (attributeId: string, key: string) => {
      const made = await catalog.attributes.createValue(manager(), { attributeId, key, translations: [{ locale: "fa", name: key }] });
      if (!made.ok) throw new Error(key);
      return made.value.valueId;
    };
    const [wine, black, s, m, l] = await Promise.all([value(color.attributeId, "wine"), value(color.attributeId, "black"), value(size.attributeId, "s"), value(size.attributeId, "m"), value(size.attributeId, "l")]);
    const category = await catalog.categories.create(manager(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] });
    if (!category.ok) throw new Error("category");
    const product = async (name: string) => {
      const made = await catalog.products.create(manager(), { primaryCategoryId: category.value.categoryId, translations: [{ locale: "fa", name }] });
      if (!made.ok) throw new Error(name);
      return made.value.productId;
    };
    return { wine, black, s, m, l, product };
  }
  const variantsOf = async (productId: string) => {
    const listed = await catalog.variants.list(manager(), { productId });
    if (!listed.ok) throw new Error("list");
    return listed.value;
  };

  it("makes one variant per colour and size, with SKUs nobody has to type", async () => {
    const t = await setup();
    const coat = await t.product("پالتو");
    expect(await saveOptions(catalog, manager(), { productId: coat, colorIds: [t.wine, t.black], sizeIds: [t.s, t.m] })).toEqual({ ok: true, value: { created: 4 } });
    const view = await variantsOf(coat);
    expect(view.axes.map((a) => a.valueIds)).toEqual([[t.wine, t.black], [t.s, t.m]]);
    expect(view.variants.map((v) => v.valueIds)).toEqual([[t.wine, t.s], [t.wine, t.m], [t.black, t.s], [t.black, t.m]]);
    expect(view.variants.every((v) => /^AV[0-9A-F]{8}-\d{2}$/.test(v.sku))).toBe(true);
  });

  it("adds only what is missing when run again, and keeps the axes fixed once variants exist", async () => {
    const t = await setup();
    const coat = await t.product("پالتو");
    await saveOptions(catalog, manager(), { productId: coat, colorIds: [t.wine], sizeIds: [t.s] });
    expect(await saveOptions(catalog, manager(), { productId: coat, colorIds: [t.wine], sizeIds: [t.s, t.l] })).toEqual({ ok: true, value: { created: 1 } });
    expect(await saveOptions(catalog, manager(), { productId: coat, colorIds: [t.wine], sizeIds: [t.s, t.l] })).toEqual({ ok: true, value: { created: 0 } });
    expect((await variantsOf(coat)).variants).toHaveLength(2);
    expect(await saveOptions(catalog, manager(), { productId: coat, colorIds: [t.wine], sizeIds: [] })).toEqual({ ok: false, issues: [{ code: "axes_frozen", path: "axes" }] });
  });

  it("gives a product without colours or sizes a single variant", async () => {
    const t = await setup();
    const scarf = await t.product("شال");
    expect(await saveOptions(catalog, manager(), { productId: scarf, colorIds: [], sizeIds: [] })).toEqual({ ok: true, value: { created: 1 } });
    expect((await variantsOf(scarf)).variants.map((v) => v.valueIds)).toEqual([[]]);
  });
});
