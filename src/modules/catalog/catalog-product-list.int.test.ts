import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { AuthorizationError, createRequestContext, type Permission, type RequestContext } from "@/shared/kernel/authorization";

import { createCatalog, type Catalog } from "./application/catalog";
import { CATALOG_PERMISSIONS } from "./domain/permissions";

// The admin product list (CC-3B): every status, newest change first, searchable by name.

let db: TestDatabase;
let appPool: Pool;
let clock: Date;
let catalog: Catalog;

beforeEach(async () => {
  clock = new Date("2030-01-01T00:00:00Z");
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  catalog = createCatalog({ pool: appPool, now: () => clock });
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const ctxWith = (permissions: readonly Permission[]): RequestContext => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "u-1", sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p) => allowed.has(p) } });
};
const manager = () => ctxWith(Object.values(CATALOG_PERMISSIONS));

function ok<T>(result: { ok: true; value: T } | { ok: false; issues: readonly unknown[] }): T {
  if (!result.ok) throw new Error(`expected success, got ${JSON.stringify(result.issues)}`);
  return result.value;
}

async function setup() {
  const category = ok(await catalog.categories.create(manager(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] })).categoryId;
  const make = async (fa: string, en?: string) => {
    clock = new Date(clock.getTime() + 60_000);
    return ok(await catalog.products.create(manager(), { primaryCategoryId: category, translations: [{ locale: "fa", name: fa }, ...(en ? [{ locale: "en", name: en }] : [])] })).productId;
  };
  return { category, make };
}

describe("the admin product list", () => {
  it("lists every status, most recently changed first, with names and what is still missing", async () => {
    const { category, make } = await setup();
    const coat = await make("پالتو کرم", "Cream coat");
    const dress = await make("پیراهن مشکی");
    clock = new Date(clock.getTime() + 60_000);
    ok(await catalog.products.archive(manager(), { productId: coat, expectedVersion: 1 }));

    const list = await catalog.products.list(manager());
    expect(list.map((p) => [p.id, p.status])).toEqual([
      [coat, "archived"],
      [dress, "draft"],
    ]);
    expect(list[0]).toMatchObject({ primaryCategoryId: category, brandId: null, activeVariants: 0, images: 0, version: 2 });
    expect(list[0]?.names).toEqual(expect.arrayContaining([{ locale: "fa", name: "پالتو کرم" }, { locale: "en", name: "Cream coat" }]));
    expect((await catalog.products.list(manager(), { status: "draft" })).map((p) => p.id)).toEqual([dress]);
  });

  it("finds products by part of a name in any language, ignoring case, and treats % and _ literally", async () => {
    const { make } = await setup();
    const coat = await make("پالتو کرم", "Cream Coat");
    await make("پیراهن مشکی", "Black dress");
    const odd = await make("کیف ۱۰۰٪", "Bag 100%_off");
    const find = async (query: string) => (await catalog.products.list(manager(), { query })).map((p) => p.id);
    expect(await find("coat")).toEqual([coat]);
    expect(await find("پالتو")).toEqual([coat]);
    expect(await find("%_")).toEqual([odd]);
    expect(await find("%")).toEqual([odd]);
    expect(await find("nothing like this")).toEqual([]);
  });

  it("returns at most the limit asked for", async () => {
    const { make } = await setup();
    for (const name of ["الف", "ب", "پ"]) await make(name);
    expect(await catalog.products.list(manager(), { limit: 2 })).toHaveLength(2);
  });

  it("needs permission to read products", async () => {
    await expect(catalog.products.list(ctxWith([]))).rejects.toBeInstanceOf(AuthorizationError);
  });
});
