import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog, type Catalog } from "@/modules/catalog";
import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { createRequestContext } from "@/shared/kernel/authorization";

import { AXIS_KEYS, ensureAxis, findAxis } from "./catalog";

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
