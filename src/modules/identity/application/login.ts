import { and, eq, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";

import { readSessionCookie, type CookiePolicy } from "../domain/cookie";
import { normalizeEmail } from "../domain/email";
import { hmacHex, type IdentityKeys } from "../domain/keys";
import type { PasswordHasher } from "../domain/password";
import { credentials, users } from "../infrastructure/schema";

import { recordAudit } from "./audit";
import { endSession, findSessionId } from "./end-session";
import { issueSession } from "./sessions";
import { beginAttempt, recordSuccess } from "./throttle";

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly ip: string | null;
  readonly userAgent?: string | null;
  readonly requestId?: string | null;
  /**
   * The browser's Cookie header, if any. A successful login ends the session it holds in the same
   * transaction that issues the new one, so neither can happen without the other.
   */
  readonly cookieHeader?: string | null;
}

export type LoginResult =
  | { readonly ok: true; readonly token: string; readonly expiresAt: Date; readonly userId: string }
  | { readonly ok: false; readonly reason: "invalid_credentials" }
  | { readonly ok: false; readonly reason: "throttled"; readonly retryAfterSeconds: number };

export interface LoginDeps {
  readonly pool: Pool;
  readonly keys: IdentityKeys;
  readonly cookie: CookiePolicy;
  readonly hasher: PasswordHasher;
  readonly now: () => Date;
}

export const MAX_LOGIN_PASSWORD_LENGTH = 1024;

export function ipHashOf(keys: IdentityKeys, ip: string | null): string {
  return hmacHex(keys.ipHash, ip ?? "unknown");
}

/**
 * Email + password login. Every failure looks the same to the caller (`invalid_credentials`),
 * work is done for unknown accounts too, and attempts are throttled and audited.
 */
export function createLogin({ pool, keys, cookie, hasher, now }: LoginDeps) {
  return async function login(input: LoginInput): Promise<LoginResult> {
    const normalized = normalizeEmail(input.email);
    // Throttle on something even for malformed input, without storing it raw.
    const accountSubject = normalized ?? `invalid:${String(input.email).slice(0, 254).toLowerCase()}`;
    const accountKey = hmacHex(keys.throttle, `account:${accountSubject}`);
    const accountIpKey = hmacHex(keys.throttle, `account_ip:${accountSubject}|${input.ip ?? "unknown"}`);
    const ipHash = ipHashOf(keys, input.ip);
    const base = { actor: { type: "anonymous" } as const, ipHash, requestId: input.requestId ?? null };

    const decision = await runInTransaction(pool, async (tx) => {
      const at = now();
      const result = await beginAttempt(tx.db, { accountKey, accountIpKey, now: at });
      if (!result.allowed) {
        await recordAudit(tx.db, { ...base, type: "auth.login", outcome: "throttled", metadata: { retryAfterSeconds: result.retryAfterSeconds }, occurredAt: at });
      }
      return result;
    });
    if (!decision.allowed) return { ok: false, reason: "throttled", retryAfterSeconds: decision.retryAfterSeconds };

    const fail = async (why: string): Promise<LoginResult> => {
      await runInTransaction(pool, (tx) =>
        recordAudit(tx.db, { ...base, type: "auth.login", outcome: "failure", metadata: { why }, occurredAt: now() }),
      );
      return { ok: false, reason: "invalid_credentials" };
    };

    if (typeof input.password !== "string" || input.password.length === 0 || input.password.length > MAX_LOGIN_PASSWORD_LENGTH) {
      await hasher.verifyAgainstDummy("x");
      return fail("bad_input");
    }

    const [row] = normalized
      ? await pool
          .query<{ id: string; status: string; password_hash: string; changed_at: string }>(
            "SELECT u.id, u.status, c.password_hash, c.password_changed_at::text AS changed_at FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.email_normalized = $1",
            [normalized],
          )
          .then((r) => r.rows)
      : [];
    if (!row) {
      await hasher.verifyAgainstDummy(input.password);
      return fail("unknown_account");
    }
    const passwordOk = await hasher.verify(input.password, row.password_hash);
    if (!passwordOk) return fail("wrong_password");
    if (row.status !== "active") return fail("disabled");

    // Rehash with current parameters when the stored ones are older (best effort, inside the success transaction).
    const upgraded = hasher.needsRehash(row.password_hash) ? await hasher.hash(input.password) : null;

    const result = await runInTransaction<LoginResult | "password_changed">(pool, async (tx) => {
      const at = now();
      // A password changed while this one was being checked is no longer a way in. The row stays
      // locked until the session exists, so a change made from now on ends that session too.
      const [current] = await tx.db
        .select({ changedAt: sql<string>`${credentials.passwordChangedAt}::text` })
        .from(credentials)
        .where(eq(credentials.userId, row.id))
        .for("update");
      if (current?.changedAt !== row.changed_at) return "password_changed";
      await recordSuccess(tx.db, accountIpKey, at);
      if (upgraded) {
        // Only over the hash that was checked: another sign-in may have upgraded it already.
        await tx.db.update(credentials).set({ passwordHash: upgraded }).where(and(eq(credentials.userId, row.id), eq(credentials.passwordHash, row.password_hash)));
      }
      const [stillActive] = await tx.db.select({ s: users.status }).from(users).where(eq(users.id, row.id)).limit(1);
      if (stillActive?.s !== "active") return { ok: false, reason: "invalid_credentials" } as const;
      const previous = await findSessionId(tx.db, keys, readSessionCookie(input.cookieHeader ?? null, cookie));
      if (previous) await endSession(tx.db, { sessionId: previous, now: at, ipHash, requestId: input.requestId ?? null });
      const session = await issueSession(tx.db, keys, { userId: row.id, now: at, userAgent: input.userAgent ?? null, ipHash });
      await recordAudit(tx.db, {
        type: "auth.login",
        actor: { type: "user", id: row.id },
        outcome: "success",
        ipHash,
        requestId: input.requestId ?? null,
        metadata: { rehashed: upgraded !== null },
        occurredAt: at,
      });
      return { ok: true, token: session.token, expiresAt: session.expiresAt, userId: row.id } as const;
    });
    return result === "password_changed" ? fail("password_changed") : result;
  };
}
