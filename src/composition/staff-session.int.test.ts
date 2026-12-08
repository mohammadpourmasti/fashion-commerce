import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS } from "@/modules/catalog";
import { createIdentity, IDENTITY_PERMISSIONS, type Identity } from "@/modules/identity";
import { createPool } from "@/shared/db/client";
import { migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { runInTransaction } from "@/shared/db/transaction";
import { AuthorizationError } from "@/shared/kernel/authorization";

import { ADMIN_SECTIONS, visibleSections } from "./admin-sections";
import { applicationAuthorization } from "./authorization";
import { authorizeStaffChange, renewSession, signIn, signOut, type RequestFacts } from "./staff-session";

const SITE = "https://shop.example.com";
const PASSWORD = "correct horse battery staple";
const OWNER = "owner@example.com";
const HOUR = 3_600_000;

let db: TestDatabase;
let appPool: Pool;
let clock: Date;
let identity: Identity;

beforeEach(async () => {
  clock = new Date("2030-01-01T00:00:00Z");
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  // As in production: everything runs as the least-privilege role.
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  identity = createIdentity({
    pool: appPool,
    authSecret: "integration-test-secret-0123456789abcdef",
    siteUrl: SITE,
    scrypt: { N: 2 ** 10, r: 8, p: 1, keyLength: 32, saltLength: 16 },
    now: () => clock,
  });
  await identity.syncCatalog(applicationAuthorization);
  const created = await identity.users.bootstrapOwner({ email: OWNER, password: PASSWORD, displayName: "Owner" });
  if (!created.ok) throw new Error(created.error.code);
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

function facts(token: string | null = null, extra: Partial<RequestFacts> = {}): RequestFacts {
  return {
    cookieHeader: token ? `__Host-session=${token}` : null,
    origin: SITE,
    referer: null,
    secFetchSite: "same-origin",
    userAgent: "vitest",
    requestId: "req-1",
    ip: null,
    ...extra,
  };
}

async function tokenFor(email = OWNER, existing: string | null = null): Promise<string> {
  const result = await signIn(identity, SITE, facts(existing), { email, password: PASSWORD });
  if (result.status !== "ok") throw new Error(result.status);
  return result.cookie.value;
}

/** What a page render does: read the session without rotating it. */
const render = (token: string | null) => identity.authenticate({ ...facts(token), rotate: false });

async function rows(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  return (await db.pool.query(sql, params)).rows;
}

async function staffWith(roleKey: string | null): Promise<string> {
  const { context } = await render(await tokenFor());
  const email = `${roleKey ?? "none"}@example.com`;
  const created = await identity.users.createUser(context, { email, password: PASSWORD });
  if (!created.ok) throw new Error(created.error.code);
  if (roleKey) expect(await identity.users.assignRole(context, { userId: created.userId, roleKey })).toEqual({ ok: true });
  return email;
}

/** Makes every update of a session fail, as an outage in the middle of a request would. */
async function breakSessionUpdates(): Promise<void> {
  await db.pool.query("CREATE FUNCTION fail_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'broken for this test'; END $$");
  await db.pool.query("CREATE TRIGGER fail_update BEFORE UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION fail_update()");
}

const liveSessions = () => rows("SELECT id FROM sessions WHERE revoked_at IS NULL");

describe("staff sign-in", () => {
  it("returns a __Host- cookie for a session that works, and audits it", async () => {
    const result = await signIn(identity, SITE, facts(), { email: ` ${OWNER.toUpperCase()} `, password: PASSWORD });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.cookie).toMatchObject({ name: "__Host-session", options: { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 7 * 24 * 3600 } });
    expect(result.cookie.options).not.toHaveProperty("domain");
    const { context } = await render(result.cookie.value);
    expect(context.actor.kind).toBe("user");
    expect(await identity.users.getSelf(context)).toEqual({ email: OWNER, displayName: "Owner" });
    expect(await rows("SELECT outcome FROM audit_events WHERE type = 'auth.login'")).toEqual([{ outcome: "success" }]);
  });

  it.each([
    ["another site", { secFetchSite: "cross-site" }],
    ["a sibling subdomain", { secFetchSite: "same-site" }],
    ["another origin", { secFetchSite: null, origin: "https://evil.example" }],
    ["no evidence of its origin", { secFetchSite: null, origin: null, referer: null }],
  ])("refuses a request from %s before looking at the credentials", async (_name, extra) => {
    expect(await signIn(identity, SITE, facts(null, extra), { email: OWNER, password: PASSWORD })).toEqual({ status: "refused" });
    expect(await rows("SELECT id FROM sessions")).toEqual([]);
    // Not even counted, so another site cannot use a visitor's browser to throttle an account.
    expect(await rows("SELECT key_hash FROM auth_throttle")).toEqual([]);
  });

  it.each([
    {}, null, "text",
    { email: OWNER }, { email: "", password: PASSWORD }, { email: OWNER, password: "" },
    { email: ["a"], password: PASSWORD }, { email: OWNER, password: "x".repeat(1025) }, { email: "a".repeat(255), password: PASSWORD },
  ])("refuses malformed input %#", async (input) => {
    expect(await signIn(identity, SITE, facts(), input)).toEqual({ status: "invalid_input" });
  });

  it("answers the same for a wrong password and an unknown account", async () => {
    expect(await signIn(identity, SITE, facts(), { email: OWNER, password: "wrong password here" })).toEqual({ status: "invalid_credentials" });
    expect(await signIn(identity, SITE, facts(), { email: "ghost@example.com", password: PASSWORD })).toEqual({ status: "invalid_credentials" });
  });

  it("throttles repeated failures even though the address is unknown", async () => {
    for (let i = 0; i < 5; i += 1) await signIn(identity, SITE, facts(), { email: OWNER, password: "wrong password here" });
    expect(await signIn(identity, SITE, facts(), { email: OWNER, password: PASSWORD })).toEqual({ status: "throttled", retryAfterSeconds: 30 });
  });

  it("ends the session this browser had, but only when the new sign-in succeeds", async () => {
    const first = await tokenFor();
    expect(await signIn(identity, SITE, facts(first), { email: OWNER, password: "wrong password here" })).toEqual({ status: "invalid_credentials" });
    expect((await render(first)).context.actor.kind).toBe("user");

    const second = await tokenFor(OWNER, first);
    expect((await render(first)).context.actor.kind).toBe("anonymous");
    expect((await render(second)).context.actor.kind).toBe("user");
  });

  it("ends the previous session even when another tab has just renewed it", async () => {
    const first = await tokenFor();
    advance(2 * HOUR);
    const renewed = await renewSession(identity, SITE, facts(first));
    const second = await tokenFor(OWNER, first);
    expect((await render(renewed!.value)).context.actor.kind).toBe("anonymous");
    expect((await render(second)).context.actor.kind).toBe("user");
    expect(await liveSessions()).toHaveLength(1);
  });

  it("issues no new session when the previous one cannot be ended", async () => {
    const first = await tokenFor();
    const before = await rows("SELECT id FROM audit_events WHERE type LIKE 'auth.%'");
    await breakSessionUpdates();
    await expect(signIn(identity, SITE, facts(first), { email: OWNER, password: PASSWORD })).rejects.toThrow();
    expect(await rows("SELECT id FROM sessions")).toHaveLength(1);
    expect((await render(first)).context.actor.kind).toBe("user");
    expect(await rows("SELECT id FROM audit_events WHERE type LIKE 'auth.%'")).toEqual(before);
  });

  it("does not record a sign-out for a previous session that had already expired", async () => {
    const first = await tokenFor();
    advance(9 * HOUR);
    await tokenFor(OWNER, first);
    expect(await liveSessions()).toHaveLength(1);
    expect(await rows("SELECT id FROM audit_events WHERE type = 'auth.logout'")).toEqual([]);
  });
});

describe("staff sign-out", () => {
  it("revokes the session on the server, clears the cookie and is audited", async () => {
    const token = await tokenFor();
    expect(await signOut(identity, SITE, facts(token))).toMatchObject({ name: "__Host-session", value: "", options: { maxAge: 0, secure: true, path: "/" } });
    // A copy of the cookie is useless afterwards.
    expect((await render(token)).context.actor.kind).toBe("anonymous");
    expect(await rows("SELECT outcome FROM audit_events WHERE type = 'auth.logout'")).toEqual([{ outcome: "success" }]);
  });

  it("works on a session that is due for rotation, and leaves no session behind", async () => {
    const token = await tokenFor();
    advance(2 * HOUR);
    await signOut(identity, SITE, facts(token));
    expect(await rows("SELECT id FROM sessions WHERE revoked_at IS NULL")).toEqual([]);
  });

  it("ends the renewed session when another tab renewed it first, and records one sign-out", async () => {
    const token = await tokenFor();
    let latest = token;
    // Twice, so the presented token is two renewals old.
    for (let i = 0; i < 2; i += 1) {
      advance(2 * HOUR);
      latest = (await renewSession(identity, SITE, facts(latest)))!.value;
    }
    expect(await signOut(identity, SITE, facts(token))).toMatchObject({ value: "", options: { maxAge: 0 } });
    expect((await render(latest)).context.actor.kind).toBe("anonymous");
    expect(await liveSessions()).toEqual([]);
    expect(await rows("SELECT outcome FROM audit_events WHERE type = 'auth.logout'")).toEqual([{ outcome: "success" }]);

    // Nothing is left to end, so a repeat records nothing.
    await signOut(identity, SITE, facts(token));
    expect(await rows("SELECT id FROM audit_events WHERE type = 'auth.logout'")).toHaveLength(1);
  });

  it("ends the renewed session when the renewal came after the request was authenticated", async () => {
    const token = await tokenFor();
    advance(2 * HOUR);
    const { context } = await render(token);
    const renewed = await renewSession(identity, SITE, facts(token));
    await identity.logout(context);
    expect((await render(renewed!.value)).context.actor.kind).toBe("anonymous");
  });

  it("waits for a renewal that is still being saved, then ends its session", async () => {
    const token = await tokenFor();
    const renewal = await db.pool.connect();
    try {
      // The two writes of a rotation, held open.
      await renewal.query("BEGIN");
      const { rows: old } = await renewal.query("UPDATE sessions SET revoked_at = $1, revoked_reason = 'rotated' RETURNING id", [clock]);
      await renewal.query(
        `INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, rotated_at, expires_at, rotated_from)
         SELECT user_id, repeat('a', 64), created_at, last_seen_at, rotated_at, expires_at, id FROM sessions WHERE id = $1`,
        [old[0].id],
      );
      const signingOut = signOut(identity, SITE, facts(token));
      await expect
        .poll(async () => (await rows("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0]!.n, { timeout: 10_000 })
        .toBeGreaterThan(0);
      await renewal.query("COMMIT");
      await signingOut;
    } finally {
      renewal.release();
    }
    expect(await liveSessions()).toEqual([]);
  });

  it("leaves no session behind when it races with renewals", async () => {
    for (let i = 0; i < 5; i += 1) {
      const token = await tokenFor();
      advance(2 * HOUR);
      await Promise.all([renewSession(identity, SITE, facts(token)), signOut(identity, SITE, facts(token)), renewSession(identity, SITE, facts(token))]);
      expect(await liveSessions()).toEqual([]);
    }
  });

  it("gives no cookie to clear and records nothing when the session cannot be revoked", async () => {
    const token = await tokenFor();
    await breakSessionUpdates();
    await expect(signOut(identity, SITE, facts(token))).rejects.toThrow();
    expect((await render(token)).context.actor.kind).toBe("user");
    expect(await rows("SELECT id FROM audit_events WHERE type = 'auth.logout'")).toEqual([]);
  });

  it("accepts a missing, malformed or unknown token", async () => {
    const token = await tokenFor();
    for (const other of [null, "x", "A".repeat(43)]) expect(await signOut(identity, SITE, facts(other))).toMatchObject({ value: "" });
    expect((await render(token)).context.actor.kind).toBe("user");
  });

  it("ignores another site's request", async () => {
    const token = await tokenFor();
    expect(await signOut(identity, SITE, facts(token, { secFetchSite: "cross-site" }))).toBeNull();
    expect((await render(token)).context.actor.kind).toBe("user");
  });
});

describe("session renewal", () => {
  it("never rotates while a page renders: an old session keeps working and is reported as due", async () => {
    const token = await tokenFor();
    expect((await render(token)).rotationDue).toBe(false);
    advance(2 * HOUR);
    // Several renders, as in real browsing: a rotation in any of them would sign the user out.
    for (let i = 0; i < 3; i += 1) {
      expect(await render(token)).toMatchObject({ rotationDue: true, rotatedCookie: null, setCookies: [], context: { actor: { kind: "user" } } });
    }
    expect(await rows("SELECT id FROM sessions")).toHaveLength(1);
  });

  it("delivers the new token, kills the old one and keeps the absolute expiry", async () => {
    const token = await tokenFor();
    const [before] = await rows("SELECT expires_at FROM sessions");
    advance(2 * HOUR);
    const renewed = await renewSession(identity, SITE, facts(token));
    expect(renewed).toMatchObject({ name: "__Host-session", options: { httpOnly: true, secure: true, maxAge: 7 * 24 * 3600 - 2 * 3600 } });
    // The old token can change nothing any more. A render is the one exception, and only briefly.
    expect((await identity.authenticate(facts(token))).context.actor.kind).toBe("anonymous");
    advance(31_000);
    expect((await render(token)).context.actor.kind).toBe("anonymous");
    expect(await render(renewed!.value)).toMatchObject({ rotationDue: false, context: { actor: { kind: "user" } } });
    expect(await rows("SELECT expires_at FROM sessions WHERE revoked_at IS NULL")).toEqual([before]);
  });

  it("writes nothing for a fresh session, no session or another site's request", async () => {
    const token = await tokenFor();
    expect(await renewSession(identity, SITE, facts(token))).toBeNull();
    expect(await renewSession(identity, SITE, facts())).toBeNull();
    advance(2 * HOUR);
    expect(await renewSession(identity, SITE, facts(token, { secFetchSite: "cross-site" }))).toBeNull();
    expect((await render(token)).context.actor.kind).toBe("user");
  });

  it("with two tabs, one renews and the other writes no cookie, so it cannot sign the first one out", async () => {
    const token = await tokenFor();
    advance(2 * HOUR);
    const results = await Promise.all([renewSession(identity, SITE, facts(token)), renewSession(identity, SITE, facts(token))]);
    const written = results.filter((cookie) => cookie !== null);
    expect(written).toHaveLength(1);
    expect((await render(written[0]!.value)).context.actor.kind).toBe("user");
  });
});

describe("a change made from the panel", () => {
  it("runs as the signed-in person, and renews a session that is due", async () => {
    const token = await tokenFor();
    const fresh = await authorizeStaffChange(identity, SITE, facts(token));
    expect(fresh).toMatchObject({ status: "ok", cookie: null });
    advance(HOUR + 1);
    const due = await authorizeStaffChange(identity, SITE, facts(token));
    if (due.status !== "ok") throw new Error(due.status);
    expect(due.context.actor.kind).toBe("user");
    expect(due.cookie?.value).toBeTruthy();
    expect(due.cookie?.value).not.toBe(token);
  });

  it("is refused from another site and for an anonymous visitor", async () => {
    const token = await tokenFor();
    expect(await authorizeStaffChange(identity, SITE, facts(token, { origin: "https://evil.example", secFetchSite: "cross-site" }))).toEqual({ status: "refused" });
    expect(await authorizeStaffChange(identity, SITE, facts(null))).toEqual({ status: "anonymous" });
  });

  it("never accepts a token that a renewal has just replaced", async () => {
    const old = await tokenFor();
    advance(HOUR + 1);
    await renewSession(identity, SITE, facts(old));
    expect(await authorizeStaffChange(identity, SITE, facts(old))).toEqual({ status: "anonymous" });
  });
});

describe("a page requested while the session was being renewed", () => {
  /** Signs in, lets the session fall due and renews it: `old` is what the page in flight carries. */
  async function renewedSession(email = OWNER) {
    const old = await tokenFor(email);
    advance(HOUR + 1);
    const renewed = await renewSession(identity, SITE, facts(old));
    return { old, fresh: renewed!.value };
  }
  const kindOf = async (token: string) => (await render(token)).context.actor.kind;

  it("still opens, as the same person on the new session, and writes no cookie", async () => {
    const { old, fresh } = await renewedSession();
    advance(29_000);
    const late = await render(old);
    const current = await render(fresh);
    expect(late.context.actor).toEqual(current.context.actor);
    expect(late).toMatchObject({ rotationDue: false, rotatedCookie: null, setCookies: [] });
    expect(await rows("SELECT count(*)::int AS live FROM sessions WHERE revoked_at IS NULL")).toEqual([{ live: 1 }]);
  });

  it("is refused from the end of the grace period", async () => {
    const { old, fresh } = await renewedSession();
    advance(30_000);
    expect(await kindOf(old)).toBe("anonymous");
    expect(await kindOf(fresh)).toBe("user");
  });

  it("is never accepted by a request that may change something", async () => {
    const { old } = await renewedSession();
    expect((await identity.authenticate(facts(old))).context.actor.kind).toBe("anonymous");
  });

  it("is refused as soon as the person signs out, also when they sign out with the old token", async () => {
    for (const presented of ["old", "fresh"] as const) {
      const session = await renewedSession();
      await signOut(identity, SITE, facts(session[presented]));
      expect(await kindOf(session.old), presented).toBe("anonymous");
    }
  });

  it("is refused as soon as the account is disabled", async () => {
    const email = "leaver@example.com";
    const owner = (await render(await tokenFor())).context;
    const created = await identity.users.createUser(owner, { email, password: PASSWORD });
    if (!created.ok) throw new Error(created.error.code);
    const { old } = await renewedSession(email);
    expect(await kindOf(old)).toBe("user");
    await identity.users.setUserStatus((await render(await tokenFor())).context, { userId: created.userId, status: "disabled" });
    expect(await kindOf(old)).toBe("anonymous");
  });

  it("is refused as soon as the password is changed from the session that replaced it", async () => {
    const { old, fresh } = await renewedSession();
    const current = (await render(fresh)).context;
    await identity.users.changePassword(current, { currentPassword: PASSWORD, newPassword: "another long passphrase entirely" });
    expect(await kindOf(old)).toBe("anonymous");
    expect(await kindOf(fresh)).toBe("user");
    await identity.users.changePassword(current, { currentPassword: "another long passphrase entirely", newPassword: PASSWORD });
  });

  it("is refused as soon as a password change ends the session that replaced it", async () => {
    const { old } = await renewedSession();
    const elsewhere = (await render(await tokenFor())).context;
    await identity.users.changePassword(elsewhere, { currentPassword: PASSWORD, newPassword: "another long passphrase entirely" });
    expect(await kindOf(old)).toBe("anonymous");
  });
});

describe("roles and sections", () => {
  const all = ADMIN_SECTIONS.map((section) => section.key);

  it.each([
    ["owner", all],
    ["identity_admin", ["staff", "audit"]],
    ["catalog_manager", ["products", "taxonomy", "media"]],
    ["catalog_editor", ["products", "media"]],
    [null, []],
  ] as const)("%s opens exactly %j, in the menu and when authorized directly", async (role, expected) => {
    const email = role === "owner" ? OWNER : await staffWith(role);
    const { context } = await render(await tokenFor(email));
    expect(await visibleSections(context)).toEqual(expected);
    for (const section of ADMIN_SECTIONS) {
      const outcome = await context.authorize(section.permission).then(() => "allowed", (error: unknown) => error);
      if ((expected as readonly string[]).includes(section.key)) expect(outcome).toBe("allowed");
      else expect(outcome).toBeInstanceOf(AuthorizationError);
    }
  });

  it("shows an anonymous visitor nothing", async () => {
    const { context } = await render(null);
    expect(await visibleSections(context)).toEqual([]);
    expect(await identity.users.getSelf(context)).toBeNull();
  });

  it("audits a refused section but not the building of the menu", async () => {
    const { context } = await render(await tokenFor(await staffWith("catalog_editor")));
    await visibleSections(context);
    expect(await rows("SELECT id FROM audit_events WHERE type = 'authz.denied'")).toEqual([]);
    await expect(context.authorize(IDENTITY_PERMISSIONS.auditRead)).rejects.toBeInstanceOf(AuthorizationError);
    expect(await rows("SELECT metadata->>'permission' AS permission FROM audit_events WHERE type = 'authz.denied'")).toEqual([{ permission: IDENTITY_PERMISSIONS.auditRead }]);
  });

  it("a removed role takes effect on the next request, without signing out", async () => {
    const email = await staffWith("catalog_editor");
    const token = await tokenFor(email);
    expect(await visibleSections((await render(token)).context)).toEqual(["products", "media"]);
    const owner = (await render(await tokenFor())).context;
    const [user] = await rows("SELECT id FROM users WHERE email_normalized = $1", [email]);
    await identity.users.revokeRole(owner, { userId: String(user!.id), roleKey: "catalog_editor" });
    expect(await visibleSections((await render(token)).context)).toEqual([]);
    // Both role changes are in the audit log.
    expect(await rows("SELECT type FROM audit_events WHERE type IN ('identity.role.assign', 'identity.role.revoke') ORDER BY occurred_at, id")).toEqual([{ type: "identity.role.assign" }, { type: "identity.role.revoke" }]);
  });
});

describe("role assignment", () => {
  it("is recorded once: assigning a role that is already assigned changes nothing", async () => {
    const email = await staffWith("catalog_editor");
    const { context } = await render(await tokenFor());
    const [user] = await rows("SELECT id FROM users WHERE email_normalized = $1", [email]);
    expect(await identity.users.assignRole(context, { userId: String(user!.id), roleKey: "catalog_editor" })).toEqual({ ok: true });
    expect(await rows("SELECT id FROM audit_events WHERE type = 'identity.role.assign'")).toHaveLength(1);
  });
});

describe("permission synchronisation", () => {
  const SYNC = "identity.role.permissions_sync";
  type Change = { role: string; change: string; permissions: string };
  const syncEvents = async () =>
    (await rows("SELECT actor_type, actor_id, subject_type, subject_id, outcome, metadata, occurred_at FROM audit_events WHERE type = $1 ORDER BY id", [SYNC])) as
      { actor_type: string; actor_id: string; subject_type: string; subject_id: string; outcome: string; metadata: Change; occurred_at: Date }[];
  const changes = async (from = 0) => (await syncEvents()).slice(from).map((event) => event.metadata);
  const grants = () => rows("SELECT r.key, p.permission_key FROM role_permissions p JOIN roles r ON r.id = p.role_id ORDER BY 1, 2");

  it("records what the first sync gave each role, as the system", async () => {
    const events = await syncEvents();
    expect(events.map((e) => e.metadata.role).sort()).toEqual(applicationAuthorization.roles.map((r) => r.key).sort());
    for (const event of events) {
      const [role] = await rows("SELECT id FROM roles WHERE key = $1", [event.metadata.role]);
      expect(event).toMatchObject({ actor_type: "system", actor_id: "identity.sync", subject_type: "role", subject_id: role!.id, outcome: "success", occurred_at: clock });
      expect(event.metadata.change).toBe("added");
    }
    // Together the events say exactly what is in the database.
    const recorded = events.flatMap((e) => e.metadata.permissions.split(" ").map((permission_key) => ({ key: e.metadata.role, permission_key })));
    const order = (list: Record<string, unknown>[]) => list.map((g) => `${g.key} ${g.permission_key}`).sort();
    expect(order(recorded)).toEqual(order(await grants()));
  });

  it("records nothing when nothing changes, also when two syncs run at once", async () => {
    const before = (await syncEvents()).length;
    await Promise.all([identity.syncCatalog(applicationAuthorization), identity.syncCatalog(applicationAuthorization)]);
    expect(await changes(before)).toEqual([]);
  });

  it("records only the permissions that were really added and removed, including a role left with none", async () => {
    const before = (await syncEvents()).length;
    const tiny = {
      permissions: [{ key: "test:one", description: "" }, { key: "test:two", description: "" }, { key: "test:three", description: "" }],
      roles: [{ key: "tester", name: "Tester", description: "", permissions: ["test:one", "test:two"] }],
    } as const;
    const withPermissions = (permissions: readonly (typeof tiny.permissions)[number]["key"][]) => ({ ...tiny, roles: [{ ...tiny.roles[0], permissions }] });
    await identity.syncCatalog(tiny);
    await identity.syncCatalog(withPermissions(["test:two", "test:three"]));
    await identity.syncCatalog(withPermissions([]));
    await identity.syncCatalog(withPermissions([]));
    expect(await changes(before)).toEqual([
      { role: "tester", change: "added", permissions: "test:one test:two" },
      { role: "tester", change: "removed", permissions: "test:one" },
      { role: "tester", change: "added", permissions: "test:three" },
      { role: "tester", change: "removed", permissions: "test:three test:two" },
    ]);
  });

  it("splits a long change over several events and loses nothing", async () => {
    const before = (await syncEvents()).length;
    // The longest keys allowed, so each event is as large as it can be.
    const keys = Array.from({ length: 60 }, (_, i) => `test:${`p${i}_`.padEnd(95, "x")}` as const);
    await identity.syncCatalog({ permissions: keys.map((key) => ({ key, description: "" })), roles: [{ key: "tester", name: "Tester", description: "", permissions: "*" }] });
    const events = await changes(before);
    expect(events).toHaveLength(3);
    expect(events.flatMap((e) => e.permissions.split(" ")).sort()).toEqual([...keys].sort());
  });

  it("changes no permission when the change cannot be recorded", async () => {
    await db.pool.query("DELETE FROM role_permissions WHERE permission_key LIKE 'catalog:%'");
    const before = await grants();
    await db.pool.query(`REVOKE INSERT ON audit_events FROM ${db.appRole}`);
    await expect(identity.syncCatalog(applicationAuthorization)).rejects.toThrow();
    expect(await grants()).toEqual(before);
  });

  it("gives the owner every permission and keeps them through repeated syncs", async () => {
    for (let i = 0; i < 2; i += 1) await identity.syncCatalog(applicationAuthorization);
    const { context } = await render(await tokenFor());
    for (const permission of applicationAuthorization.permissions) expect(await context.can(permission.key), permission.key).toBe(true);
  });

  it("repairs an owner that an earlier identity-only sync left without catalog permissions", async () => {
    // The state the old identity:create-admin script produced.
    await db.pool.query("DELETE FROM role_permissions WHERE permission_key LIKE 'catalog:%'");
    const { context } = await render(await tokenFor());
    expect(await context.can(CATALOG_PERMISSIONS.productsManage)).toBe(false);
    const before = (await syncEvents()).length;
    await identity.syncCatalog(applicationAuthorization);
    expect(await context.can(CATALOG_PERMISSIONS.productsManage)).toBe(true);
    const repaired = (await changes(before)).find((change) => change.role === "owner");
    expect(repaired).toMatchObject({ change: "added" });
    expect(repaired!.permissions.split(" ").sort()).toEqual(Object.values(CATALOG_PERMISSIONS).sort());
  });
});

describe("audit port", () => {
  const record = { type: "test.thing.change", subject: { type: "thing", id: "42" }, outcome: "success", metadata: { field: "name" } } as const;

  it("takes who and which request from the context", async () => {
    const { context } = await render(await tokenFor());
    await runInTransaction(appPool, (tx) => identity.audit.record(tx, context, record));
    const [row] = await rows("SELECT actor_type, actor_id, subject_type, subject_id, outcome, request_id, metadata, occurred_at FROM audit_events WHERE type = $1", [record.type]);
    expect(row).toEqual({
      actor_type: "user",
      actor_id: context.actor.kind === "user" ? context.actor.userId : "",
      subject_type: "thing",
      subject_id: "42",
      outcome: "success",
      request_id: "req-1",
      metadata: { field: "name" },
      occurred_at: clock,
    });
  });

  it("is rolled back together with the change it describes", async () => {
    const { context } = await render(await tokenFor());
    const failing = runInTransaction(appPool, async (tx) => {
      await identity.audit.record(tx, context, record);
      throw new Error("the change failed");
    });
    await expect(failing).rejects.toThrow("the change failed");
    expect(await rows("SELECT id FROM audit_events WHERE type = $1", [record.type])).toEqual([]);
  });
});
