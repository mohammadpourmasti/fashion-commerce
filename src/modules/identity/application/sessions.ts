import { and, eq, isNull, lt, ne } from "drizzle-orm";

import type { Database } from "@/shared/db/client";

import { generateSessionToken, hashSessionToken, isWellFormedSessionToken, type IdentityKeys } from "../domain/keys";
import { credentials, sessions, users } from "../infrastructure/schema";

export const SESSION_POLICY = {
  absoluteMs: 7 * 24 * 3_600_000,
  idleMs: 8 * 3_600_000,
  rotateAfterMs: 3_600_000,
  touchEveryMs: 60_000,
  /** How long a renewed token may still open a page; see `resolveSession`. */
  replacedGraceMs: 30_000,
} as const;

export type RevokeReason = "logout" | "rotated" | "password_changed" | "user_disabled" | "admin" | "expired";

export interface IssuedSession {
  readonly token: string;
  readonly sessionId: string;
  readonly expiresAt: Date;
}

export interface ResolvedSession {
  readonly sessionId: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly rotatedAt: Date;
}

export interface SessionMeta {
  readonly userAgent?: string | null;
  readonly ipHash?: string | null;
}

/** Creates a session and returns the raw token once. Only its keyed hash is stored. */
export async function issueSession(
  db: Database,
  keys: IdentityKeys,
  input: { userId: string; now: Date; expiresAt?: Date; rotatedFrom?: string } & SessionMeta,
): Promise<IssuedSession> {
  const token = generateSessionToken();
  const expiresAt = input.expiresAt ?? new Date(input.now.getTime() + SESSION_POLICY.absoluteMs);
  const [row] = await db
    .insert(sessions)
    .values({
      userId: input.userId,
      tokenHash: hashSessionToken(token, keys),
      createdAt: input.now,
      lastSeenAt: input.now,
      rotatedAt: input.now,
      expiresAt,
      rotatedFrom: input.rotatedFrom ?? null,
      userAgent: input.userAgent?.slice(0, 256) ?? null,
      ipHash: input.ipHash ?? null,
    })
    .returning({ id: sessions.id });
  if (!row) throw new Error("session insert returned no row");
  return { token, sessionId: row.id, expiresAt };
}

/** Within both limits: the absolute expiry and the idle time. Says nothing about revocation. */
export function isUsable(session: { readonly expiresAt: Date; readonly lastSeenAt: Date }, now: Date): boolean {
  return session.expiresAt.getTime() > now.getTime() && now.getTime() - session.lastSeenAt.getTime() < SESSION_POLICY.idleMs;
}

/**
 * Looks a presented token up. Returns null for anything not currently valid: malformed,
 * unknown, revoked, past the absolute expiry, idle too long, or belonging to a disabled user.
 *
 * `acceptReplaced` is for page renders only. A page requested just before a renewal finished still
 * carries the old token. For `replacedGraceMs` after the renewal such a token resolves to the
 * session that replaced it, as long as that one is still live, so sign-out, a password change or
 * disabling the account refuses the old token at once.
 */
export async function resolveSession(
  db: Database,
  keys: IdentityKeys,
  token: string,
  now: Date,
  options: { readonly acceptReplaced?: boolean } = {},
): Promise<ResolvedSession | null> {
  if (!isWellFormedSessionToken(token)) return null;
  const [row] = await db
    .select({
      id: sessions.id,
      userId: sessions.userId,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
      rotatedAt: sessions.rotatedAt,
      lastSeenAt: sessions.lastSeenAt,
      revokedAt: sessions.revokedAt,
      revokedReason: sessions.revokedReason,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashSessionToken(token, keys)))
    .limit(1);
  if (!row || row.status !== "active") return null;
  if (row.revokedAt) {
    if (!options.acceptReplaced || row.revokedReason !== "rotated") return null;
    if (now.getTime() - row.revokedAt.getTime() >= SESSION_POLICY.replacedGraceMs) return null;
    return replacementOf(db, row.id, row.userId, row.revokedAt, now);
  }
  if (!isUsable(row, now)) return null;

  if (now.getTime() - row.lastSeenAt.getTime() >= SESSION_POLICY.touchEveryMs) {
    await db.update(sessions).set({ lastSeenAt: now }).where(and(eq(sessions.id, row.id), isNull(sessions.revokedAt)));
  }
  return { sessionId: row.id, userId: row.userId, expiresAt: row.expiresAt, createdAt: row.createdAt, rotatedAt: row.rotatedAt };
}

/**
 * The live session a rotation created from `sessionId`, or null when there is none any more, or when
 * the password has been changed since. A change made from the replacement itself keeps that session,
 * so the replacement being live is not enough.
 */
async function replacementOf(db: Database, sessionId: string, userId: string, rotatedAt: Date, now: Date): Promise<ResolvedSession | null> {
  const [credential] = await db.select({ changedAt: credentials.passwordChangedAt }).from(credentials).where(eq(credentials.userId, userId)).limit(1);
  if (credential?.changedAt && credential.changedAt >= rotatedAt) return null;
  const [next] = await db
    .select({
      id: sessions.id,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
      rotatedAt: sessions.rotatedAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), eq(sessions.rotatedFrom, sessionId), isNull(sessions.revokedAt)))
    .limit(1);
  if (!next || !isUsable(next, now)) return null;
  return { sessionId: next.id, userId, expiresAt: next.expiresAt, createdAt: next.createdAt, rotatedAt: next.rotatedAt };
}

export function shouldRotate(session: ResolvedSession, now: Date): boolean {
  return now.getTime() - session.rotatedAt.getTime() >= SESSION_POLICY.rotateAfterMs;
}

/**
 * Replaces a session with a fresh token, keeping the absolute expiry.
 * Returns null if another request already rotated or revoked it (exactly one wins).
 */
export async function rotateSession(
  db: Database,
  keys: IdentityKeys,
  session: ResolvedSession,
  now: Date,
  meta: SessionMeta = {},
): Promise<IssuedSession | null> {
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: now, revokedReason: "rotated" })
    .where(and(eq(sessions.id, session.sessionId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (revoked.length === 0) return null;
  return issueSession(db, keys, {
    userId: session.userId,
    now,
    expiresAt: session.expiresAt,
    rotatedFrom: session.sessionId,
    ...meta,
  });
}

export async function revokeUserSessions(
  db: Database,
  userId: string,
  reason: RevokeReason,
  now: Date,
  exceptSessionId?: string,
): Promise<number> {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: now, revokedReason: reason })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        ...(exceptSessionId ? [ne(sessions.id, exceptSessionId)] : []),
      ),
    )
    .returning({ id: sessions.id });
  return rows.length;
}

/** Housekeeping: deletes sessions that expired or were revoked more than `retainMs` ago. */
export async function purgeSessions(db: Database, now: Date, retainMs = 30 * 24 * 3_600_000): Promise<number> {
  const cutoff = new Date(now.getTime() - retainMs);
  const rows = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, cutoff))
    .returning({ id: sessions.id });
  return rows.length;
}
