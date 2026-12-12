import { desc, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { createDatabase } from "@/shared/db/client";
import { GLOBAL_SCOPE, type RequestContext } from "@/shared/kernel/authorization";

import { IDENTITY_PERMISSIONS } from "../domain/catalog";
import { auditEvents, users } from "../infrastructure/schema";

/** One page of the log. */
export const AUDIT_PAGE_SIZE = 50;

export interface AuditView {
  readonly id: string;
  readonly occurredAt: Date;
  /** Dotted lowercase, for example `identity.role.assign`. */
  readonly type: string;
  readonly outcome: "success" | "failure" | "denied" | "throttled";
  readonly actor: { readonly type: "anonymous" | "user" | "system"; readonly id: string | null; /** The person's email, when they still exist. */ readonly label: string | null };
  readonly subject: { readonly type: string; readonly id: string; readonly label: string | null } | null;
  /** Small non-secret facts the writer attached (a role key, a count). */
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface AuditPage {
  readonly entries: readonly AuditView[];
  /** Pass back as `before` for the next, older page; null on the last page. */
  readonly next: string | null;
}

/** `<timestamp as the database prints it>|<id>`: the database's own text keeps the microseconds a JavaScript date would drop. */
const CURSOR = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-](?:0\d|1[0-4])(?::[0-5]\d)?)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const OUTCOMES = new Set(["success", "failure", "denied", "throttled"]);
const ACTORS = new Set(["anonymous", "user", "system"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The two halves of a cursor, or null when it is not one, including a date that does not exist. */
function readCursor(value: string): { at: string; id: string } | null {
  const match = CURSOR.exec(value);
  if (!match) return null;
  const [, at = "", id = ""] = match;
  const wall = at.slice(0, 19).replace(" ", "T");
  const parsed = new Date(`${wall}Z`);
  // A month of 99 does not parse; the 30th of February parses as another day.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(wall) ? { at, id } : null;
}

/** Reads the security audit log (newest first). Writing it is `recordAudit`, in the same transaction as each change. */
export function createAuditReader(pool: Pool) {
  return {
    async list(ctx: RequestContext, options: { before?: string | undefined } = {}): Promise<AuditPage> {
      await ctx.authorize(IDENTITY_PERMISSIONS.auditRead, GLOBAL_SCOPE);
      const db = createDatabase(pool);
      // A cursor that does not read as one is ignored: the newest page is shown.
      const cursor = options.before ? readCursor(options.before) : null;
      const rows = await db
        .select({
          id: auditEvents.id,
          occurredAt: auditEvents.occurredAt,
          cursorAt: sql<string>`${auditEvents.occurredAt}::text`,
          type: auditEvents.type,
          outcome: auditEvents.outcome,
          actorType: auditEvents.actorType,
          actorId: auditEvents.actorId,
          subjectType: auditEvents.subjectType,
          subjectId: auditEvents.subjectId,
          metadata: auditEvents.metadata,
        })
        .from(auditEvents)
        .where(cursor ? sql`(${auditEvents.occurredAt}, ${auditEvents.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : undefined)
        .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
        .limit(AUDIT_PAGE_SIZE + 1);

      const page = rows.slice(0, AUDIT_PAGE_SIZE);
      // Names of the people involved, in one read. Ids that are not ids (a system name) are skipped.
      const ids = [...new Set(page.flatMap((r) => [r.actorType === "user" ? r.actorId : null, r.subjectType === "user" ? r.subjectId : null]).filter((id): id is string => !!id && UUID.test(id)))];
      const people = ids.length === 0 ? [] : await db.select({ id: users.id, email: users.email }).from(users).where(sql`${users.id} IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
      const emailOf = new Map(people.map((p) => [p.id, p.email]));

      const last = page[page.length - 1];
      return {
        entries: page.map((r) => ({
          id: r.id,
          occurredAt: r.occurredAt,
          type: r.type,
          outcome: (OUTCOMES.has(r.outcome) ? r.outcome : "failure") as AuditView["outcome"],
          actor: { type: (ACTORS.has(r.actorType) ? r.actorType : "system") as AuditView["actor"]["type"], id: r.actorId, label: r.actorType === "user" && r.actorId ? (emailOf.get(r.actorId) ?? null) : null },
          subject: r.subjectType && r.subjectId ? { type: r.subjectType, id: r.subjectId, label: r.subjectType === "user" ? (emailOf.get(r.subjectId) ?? null) : null } : null,
          metadata: scalars(r.metadata),
        })),
        next: rows.length > AUDIT_PAGE_SIZE && last ? `${last.cursorAt}|${last.id}` : null,
      };
    },
  };
}

/** Only plain values: the column is jsonb, and what comes back is not trusted to be small or flat. */
function scalars(value: unknown): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (item === null || typeof item === "string" || typeof item === "number" || typeof item === "boolean") out[key] = item;
    }
  }
  return out;
}
