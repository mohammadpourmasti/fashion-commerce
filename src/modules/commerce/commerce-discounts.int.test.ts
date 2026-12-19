import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog } from "@/modules/catalog";
import { createPool } from "@/shared/db/client";
import { migrateDown, migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { AuthorizationError, createRequestContext, type Permission } from "@/shared/kernel/authorization";

import { createDiscounts, type DiscountInput, type Discounts } from "./application/discounts";
import { COMMERCE_PERMISSIONS } from "./domain/permissions";

// Migration 0005 and the discount service (ADR-044) against a throwaway PostgreSQL, as the
// least-privilege application role.

let db: TestDatabase;
let appPool: Pool;
let discounts: Discounts;

beforeEach(async () => {
  db = await createTestDatabase();
  // Up to its own migration, so the revert below reverts 0005 and not a later one.
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole, to: 5 });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  discounts = createDiscounts({ pool: appPool });
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const ctxWith = (permissions: readonly Permission[]) => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "u-1", sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p) => allowed.has(p) } });
};
const manager = () => ctxWith([...Object.values(COMMERCE_PERMISSIONS), ...Object.values(CATALOG_PERMISSIONS)]);
const input = (extra: Partial<DiscountInput> = {}): DiscountInput => ({ name: "Autumn", code: null, kind: "percent", value: 15, scope: "all", targetId: null, startsAt: null, endsAt: null, ...extra });
const codes = (result: { ok: boolean; issues?: readonly { code: string }[] }) => (result.ok ? [] : (result.issues ?? []).map((i) => i.code));
const events = async () => (await db.pool.query("SELECT count(*)::int AS n FROM outbox_events WHERE type = 'commerce.discount.changed'")).rows[0].n;

describe("discounts", () => {
  it("need their own permissions to read and to change", async () => {
    await expect(discounts.list(ctxWith([]))).rejects.toBeInstanceOf(AuthorizationError);
    const reader = ctxWith([COMMERCE_PERMISSIONS.discountsRead]);
    expect(await discounts.list(reader)).toEqual([]);
    await expect(discounts.create(reader, input())).rejects.toBeInstanceOf(AuthorizationError);
    await expect(discounts.setStatus(reader, { id: "00000000-0000-7000-8000-000000000000", status: "paused" })).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("are created, listed, changed with the version seen, paused and resumed, each as an event", async () => {
    const made = await discounts.create(manager(), input({ code: "AUTUMN" }));
    if (!made.ok) throw new Error("not made");
    const [first] = await discounts.list(manager());
    expect(first).toMatchObject({ id: made.value.id, name: "Autumn", code: "AUTUMN", kind: "percent", value: 15, scope: "all", targetId: null, status: "active", version: 1 });
    const update = { ...input({ kind: "amount", value: 500_000 }), id: made.value.id, version: 1 };
    expect(await discounts.update(manager(), update)).toEqual({ ok: true, value: { version: 2 } });
    expect(codes(await discounts.update(manager(), update))).toEqual(["discount_changed"]);
    expect((await discounts.setStatus(manager(), { id: made.value.id, status: "paused" })).ok).toBe(true);
    expect((await discounts.setStatus(manager(), { id: made.value.id, status: "paused" })).ok).toBe(true); // again: nothing happens
    expect((await discounts.list(manager()))[0]).toMatchObject({ kind: "amount", value: 500_000, code: null, status: "paused", version: 3 });
    expect((await discounts.setStatus(manager(), { id: made.value.id, status: "active" })).ok).toBe(true);
    expect(await events()).toBe(4);
  });

  it("refuse a code already in use, a missing target and unknown ids", async () => {
    expect((await discounts.create(manager(), input({ code: "ONCE" }))).ok).toBe(true);
    expect(codes(await discounts.create(manager(), input({ code: "ONCE" })))).toEqual(["discount_code_taken"]);
    const nowhere = "00000000-0000-7000-8000-000000000000";
    expect(codes(await discounts.create(manager(), input({ scope: "category", targetId: nowhere })))).toEqual(["discount_target"]);
    expect(codes(await discounts.create(manager(), input({ scope: "product", targetId: "not-an-id" })))).toEqual(["discount_target"]);
    expect(codes(await discounts.update(manager(), { ...input(), id: nowhere, version: 1 }))).toEqual(["discount_not_found"]);
    expect(codes(await discounts.setStatus(manager(), { id: "x", status: "paused" }))).toEqual(["discount_not_found"]);
  });

  it("can aim at a category, and the application role can never delete one", async () => {
    const category = await createCatalog({ pool: appPool }).categories.create(manager(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] });
    if (!category.ok) throw new Error("category");
    expect((await discounts.create(manager(), input({ scope: "category", targetId: category.value.categoryId }))).ok).toBe(true);
    expect((await discounts.list(manager()))[0]?.targetId).toBe(category.value.categoryId);
    await expect(appPool.query("DELETE FROM discounts")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("migration 0005", () => {
  it("reverts while empty and refuses once a discount exists", async () => {
    await discounts.create(manager(), input());
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM discounts");
    expect(await migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).toEqual({ reverted: ["0005_discounts"] });
  });
});
