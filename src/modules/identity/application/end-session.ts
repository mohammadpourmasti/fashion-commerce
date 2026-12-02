import { and, eq, isNull } from "drizzle-orm";

import type { Database } from "@/shared/db/client";

import { hashSessionToken, isWellFormedSessionToken, type IdentityKeys } from "../domain/keys";
import { sessions } from "../infrastructure/schema";

import { recordAudit } from "./audit";
import { isUsable } from "./sessions";

export interface EndSessionInput {
  readonly sessionId: string;
  readonly now: Date;
  readonly ipHash: string | null;
  readonly requestId: string | null;
}

/**
 * Ends a session on sign-out, together with any session it was rotated into. Another tab may renew
 * the session just before or during the sign-out; revoking only the presented one would then leave
 * its replacement signed in.
 *
 * Each update waits for a rotation that is running on the same row, so when it finds the row
 * already revoked, the replacement is visible to the next query. A session is replaced at most
 * once, so there is one chain, and it ends at the only session that can still be live.
 * The sign-out is audited only if it ended a usable session.
 */
export async function endSession(db: Database, input: EndSessionInput): Promise<void> {
  let id: string | undefined = input.sessionId;
  while (id) {
    const [ended]: { userId: string; expiresAt: Date; lastSeenAt: Date }[] = await db
      .update(sessions)
      .set({ revokedAt: input.now, revokedReason: "logout" })
      .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)))
      .returning({ userId: sessions.userId, expiresAt: sessions.expiresAt, lastSeenAt: sessions.lastSeenAt });
    if (ended) {
      if (isUsable(ended, input.now)) {
        await recordAudit(db, {
          type: "auth.logout",
          actor: { type: "user", id: ended.userId },
          outcome: "success",
          ipHash: input.ipHash,
          requestId: input.requestId,
          occurredAt: input.now,
        });
      }
      return;
    }
    const [next]: { id: string }[] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.rotatedFrom, id)).limit(1);
    id = next?.id;
  }
}

/** The id of the session a token was issued for, even when that session has ended or been replaced. */
export async function findSessionId(db: Database, keys: IdentityKeys, token: string | null): Promise<string | null> {
  if (!token || !isWellFormedSessionToken(token)) return null;
  const [row] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.tokenHash, hashSessionToken(token, keys))).limit(1);
  return row?.id ?? null;
}
