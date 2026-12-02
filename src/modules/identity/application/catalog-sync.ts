import { and, eq, notInArray, sql } from "drizzle-orm";
import type { Pool } from "pg";

import type { Database } from "@/shared/db/client";
import { runInTransaction } from "@/shared/db/transaction";
import type { AuthorizationCatalog } from "@/shared/kernel/authorization";

import { permissions, rolePermissions, roles } from "../infrastructure/schema";

import { recordAudit } from "./audit";

const CATALOG_LOCK = 727450001;

/** Keeps one event far below the audit table's 4 KB limit: a permission key has at most 100 characters. */
const KEYS_PER_EVENT = 25;

/**
 * Makes the database match the code-defined catalog: upserts permissions and roles and
 * sets each catalog role's permission list exactly. Roles with `"*"` receive every
 * catalog permission. Roles or permissions that exist only in the database (custom
 * roles) are left alone. Idempotent and safe to run concurrently.
 *
 * Every role whose permissions really change is audited in the same transaction, so a change
 * cannot be kept without its record. A sync that changes nothing records nothing.
 */
export async function syncAuthorizationCatalog(pool: Pool, catalog: AuthorizationCatalog, now: () => Date = () => new Date()): Promise<void> {
  const allKeys = catalog.permissions.map((p) => p.key);
  await runInTransaction(pool, async ({ db }) => {
    await db.execute(sql`SELECT pg_advisory_xact_lock(${CATALOG_LOCK})`);
    const at = now();
    for (const p of catalog.permissions) {
      await db
        .insert(permissions)
        .values({ key: p.key, description: p.description })
        .onConflictDoUpdate({ target: permissions.key, set: { description: p.description } });
    }
    for (const role of catalog.roles) {
      const [row] = await db
        .insert(roles)
        .values({ key: role.key, name: role.name, description: role.description })
        .onConflictDoUpdate({ target: roles.key, set: { name: role.name, description: role.description } })
        .returning({ id: roles.id });
      if (!row) throw new Error(`role upsert returned no row for ${role.key}`);
      const wanted = role.permissions === "*" ? allKeys : [...role.permissions];
      const ofRole = eq(rolePermissions.roleId, row.id);
      // `returning` reports what changed, not what was asked for.
      const removed = await db
        .delete(rolePermissions)
        .where(wanted.length ? and(ofRole, notInArray(rolePermissions.permissionKey, wanted)) : ofRole)
        .returning({ key: rolePermissions.permissionKey });
      const added = wanted.length
        ? await db
            .insert(rolePermissions)
            .values(wanted.map((permissionKey) => ({ roleId: row.id, permissionKey })))
            .onConflictDoNothing()
            .returning({ key: rolePermissions.permissionKey })
        : [];
      await auditChange(db, { id: row.id, key: role.key }, "removed", removed.map((r) => r.key), at);
      await auditChange(db, { id: row.id, key: role.key }, "added", added.map((r) => r.key), at);
    }
  });
}

/** A long list is split over several events rather than cut short. */
async function auditChange(db: Database, role: { id: string; key: string }, change: "added" | "removed", keys: readonly string[], at: Date): Promise<void> {
  const sorted = [...keys].sort();
  for (let start = 0; start < sorted.length; start += KEYS_PER_EVENT) {
    await recordAudit(db, {
      type: "identity.role.permissions_sync",
      actor: { type: "system", id: "identity.sync" },
      subject: { type: "role", id: role.id },
      outcome: "success",
      metadata: { role: role.key, change, permissions: sorted.slice(start, start + KEYS_PER_EVENT).join(" ") },
      occurredAt: at,
    });
  }
}
