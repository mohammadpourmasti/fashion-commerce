import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPool } from "@/shared/db/client";
import { migrateDown, migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";

import { createCustomers, CUSTOMER_SESSION_DAYS, CUSTOMER_SESSIONS_MAX, type Customers } from "./application/customers";

// Migration 0008 and shoppers' sessions (ADR-050) against a throwaway PostgreSQL, as the application role.

let db: TestDatabase;
let appPool: Pool;
let customers: Customers;
let clock = new Date("2026-12-20T10:00:00Z");
const phone = "09121234567";

beforeEach(async () => {
  clock = new Date("2026-12-20T10:00:00Z");
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 4, options: `-c role=${db.appRole}` });
  customers = createCustomers({ pool: appPool, now: () => clock });
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

describe("a shopper's session", () => {
  it("opens for a number, names the shopper and is a 43-character secret", async () => {
    const session = await customers.startSession(phone);
    expect(session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(session.expiresAt.getTime() - clock.getTime()).toBe(CUSTOMER_SESSION_DAYS * 86_400_000);
    expect(await customers.resolve(session.token)).toMatchObject({ phone });
    const { rows } = await db.pool.query("SELECT token_hash FROM customer_sessions");
    expect(JSON.stringify(rows)).not.toContain(session.token);
  });

  it("makes one customer per number however often they sign in", async () => {
    await customers.startSession(phone);
    await customers.startSession(phone);
    const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM customers");
    expect(rows[0].n).toBe(1);
  });

  it("refuses a bad number, an unknown, malformed or expired token, and a signed-out one", async () => {
    await expect(customers.startSession("12345")).rejects.toThrow();
    expect(await customers.resolve("x".repeat(43))).toBeNull();
    expect(await customers.resolve("short")).toBeNull();
    const session = await customers.startSession(phone);
    clock = new Date(session.expiresAt.getTime() + 1);
    expect(await customers.resolve(session.token)).toBeNull();
    clock = new Date("2026-12-20T10:00:00Z");
    const second = await customers.startSession(phone);
    await customers.endSession(second.token);
    await customers.endSession(second.token);
    expect(await customers.resolve(second.token)).toBeNull();
  });

  it("keeps only the newest few sessions of a shopper", async () => {
    const tokens: string[] = [];
    for (let n = 0; n <= CUSTOMER_SESSIONS_MAX; n++) {
      clock = new Date(clock.getTime() + 1000);
      tokens.push((await customers.startSession(phone)).token);
    }
    expect(await customers.resolve(tokens[0]!)).toBeNull();
    expect(await customers.resolve(tokens.at(-1)!)).not.toBeNull();
  });

  it("cannot be deleted by the application role", async () => {
    await customers.startSession(phone);
    await expect(appPool.query("DELETE FROM customer_sessions")).rejects.toMatchObject({ code: "42501" });
    await expect(appPool.query("DELETE FROM customers")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("migration 0008", () => {
  it("goes down while empty, and refuses once a shopper exists", async () => {
    await customers.startSession(phone);
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM customer_sessions");
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM customers");
    expect(await migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).toEqual({ reverted: ["0008_customers"] });
  });
});
