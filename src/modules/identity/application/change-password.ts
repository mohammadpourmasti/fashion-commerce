import { and, eq } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";
import type { RequestContext } from "@/shared/kernel/authorization";

import { IDENTITY_PERMISSIONS } from "../domain/catalog";
import { hmacHex, type IdentityKeys } from "../domain/keys";
import { checkPasswordPolicy, type PasswordHasher, type PasswordPolicyIssue } from "../domain/password";
import { credentials } from "../infrastructure/schema";

import { recordAudit } from "./audit";
import { ipHashOf, MAX_LOGIN_PASSWORD_LENGTH } from "./login";
import { revokeUserSessions } from "./sessions";
import { beginAttempt, recordSuccess } from "./throttle";

export type ChangePasswordResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error:
        | { readonly code: "invalid_credentials" | "password_unchanged" | "not_found" }
        | { readonly code: "weak_password"; readonly issues: PasswordPolicyIssue[] }
        | { readonly code: "throttled"; readonly retryAfterSeconds: number };
    };

export interface ChangePasswordDeps {
  readonly pool: Pool;
  readonly keys: IdentityKeys;
  readonly hasher: PasswordHasher;
  readonly now: () => Date;
}

type Tx = Parameters<Parameters<typeof runInTransaction>[1]>[0];

/**
 * Changes the signed-in person's own password after checking the current one, and ends their other
 * sessions. It needs no permission and takes no account id. Wrong guesses are slowed down like
 * sign-in attempts (ADR-017) and written to the log, so a borrowed, signed-in browser cannot be
 * used to guess the password.
 */
export function createChangePassword({ pool, keys, hasher, now }: ChangePasswordDeps) {
  return async function changePassword(ctx: RequestContext, input: { currentPassword: string; newPassword: string }): Promise<ChangePasswordResult> {
    if (ctx.actor.kind !== "user") {
      await ctx.authorize(IDENTITY_PERMISSIONS.usersRead); // throws "unauthenticated" / "forbidden"
      return { ok: false, error: { code: "not_found" } };
    }
    const { userId, sessionId } = ctx.actor;
    const [row] = await pool
      .query<{ password_hash: string; email_normalized: string }>(
        "SELECT c.password_hash, u.email_normalized FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.user_id = $1 AND u.status = 'active'",
        [userId],
      )
      .then((r) => r.rows);
    if (!row) return { ok: false, error: { code: "not_found" } };

    // Its own counters, apart from sign-in: mistakes here do not lock anyone out of signing in.
    const accountKey = hmacHex(keys.throttle, `password_change:${userId}`);
    const accountIpKey = hmacHex(keys.throttle, `password_change_ip:${userId}|${ctx.ip ?? "unknown"}`);
    const record = (tx: Tx, outcome: "success" | "failure" | "throttled", metadata: Record<string, string | number>, at: Date) =>
      recordAudit(tx.db, { type: "identity.password.change", actor: { type: "user", id: userId }, subject: { type: "user", id: userId }, outcome, ipHash: ipHashOf(keys, ctx.ip), requestId: ctx.requestId, metadata, occurredAt: at });

    const decision = await runInTransaction(pool, async (tx) => {
      const at = now();
      const attempt = await beginAttempt(tx.db, { accountKey, accountIpKey, now: at });
      if (!attempt.allowed) await record(tx, "throttled", { retryAfterSeconds: attempt.retryAfterSeconds }, at);
      return attempt;
    });
    if (!decision.allowed) return { ok: false, error: { code: "throttled", retryAfterSeconds: decision.retryAfterSeconds } };

    const current = input.currentPassword;
    if (current.length === 0 || current.length > MAX_LOGIN_PASSWORD_LENGTH || !(await hasher.verify(current, row.password_hash))) {
      await runInTransaction(pool, (tx) => record(tx, "failure", { why: "wrong_password" }, now()));
      return { ok: false, error: { code: "invalid_credentials" } };
    }
    // The current password was right: what follows is not guessing.
    await runInTransaction(pool, (tx) => recordSuccess(tx.db, accountIpKey, now()));
    const issues = checkPasswordPolicy(input.newPassword, { email: row.email_normalized });
    if (issues.length > 0) return { ok: false, error: { code: "weak_password", issues } };
    // A "change" to the same password would leave a password someone else chose in place.
    if (input.newPassword.normalize("NFKC") === current.normalize("NFKC")) return { ok: false, error: { code: "password_unchanged" } };

    // Hashing is slow and the transaction may be retried, so it happens outside it.
    const passwordHash = await hasher.hash(input.newPassword);
    return runInTransaction(pool, async (tx): Promise<ChangePasswordResult> => {
      const at = now();
      // Only over the password that was just checked: of two changes at once, one wins.
      const changed = await tx.db
        .update(credentials)
        .set({ passwordHash, passwordChangedAt: at })
        .where(and(eq(credentials.userId, userId), eq(credentials.passwordHash, row.password_hash)))
        .returning({ id: credentials.userId });
      if (changed.length === 0) return { ok: false, error: { code: "invalid_credentials" } };
      const revoked = await revokeUserSessions(tx.db, userId, "password_changed", at, sessionId);
      await record(tx, "success", { revokedSessions: revoked }, at);
      return { ok: true };
    });
  };
}
