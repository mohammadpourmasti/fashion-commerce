import type { Pool } from "pg";

import { ANONYMOUS, createRequestContext, type Actor, type RequestContext } from "@/shared/kernel/authorization";
import { runInTransaction } from "@/shared/db/transaction";

import {
  buildClearCookie,
  buildSessionCookie,
  clearCookieWrite,
  readSessionCookie,
  sessionCookieWrite,
  type CookiePolicy,
  type SessionCookieWrite,
} from "../domain/cookie";
import type { IdentityKeys } from "../domain/keys";

import { recordAudit } from "./audit";
import { endSession, findSessionId } from "./end-session";
import { ipHashOf } from "./login";
import { resolveSession, rotateSession, shouldRotate } from "./sessions";
import type { Authorizer } from "@/shared/kernel/authorization";

export interface ContextDeps {
  readonly pool: Pool;
  readonly keys: IdentityKeys;
  readonly cookie: CookiePolicy;
  readonly now: () => Date;
  readonly authorizer: Authorizer;
}

export interface AuthenticatedRequest {
  readonly context: RequestContext;
  /** `Set-Cookie` values the response must carry (a rotated session, or clearing a dead one). */
  readonly setCookies: readonly string[];
  /** The rotated session's cookie as data, or null when this call rotated nothing. */
  readonly rotatedCookie: SessionCookieWrite | null;
  /** True when the session is due for rotation but the caller passed `rotate: false`. */
  readonly rotationDue: boolean;
}

export interface AuthenticateInput {
  readonly cookieHeader: string | null;
  readonly requestId: string;
  readonly ip: string | null;
  readonly userAgent?: string | null;
  /**
   * Pass false when the response cannot set cookies, such as a Server Component render. Rotating
   * there would revoke the browser's token without delivering the new one and sign the user out.
   * It also accepts a token replaced moments ago (`resolveSession`), so pass it for reads only,
   * never in a request that changes something.
   */
  readonly rotate?: boolean;
}

export function createContextFactory(deps: ContextDeps) {
  const { pool, keys, cookie, now, authorizer } = deps;

  function build(input: AuthenticateInput, actor: Actor): RequestContext {
    return createRequestContext({
      requestId: input.requestId,
      actor,
      ip: input.ip,
      authorizer,
      onDenied: async ({ actor: who, permission, scope, code }) => {
        // Best effort: a failure to audit must never change the decision.
        await runInTransaction(pool, (tx) =>
          recordAudit(tx.db, {
            type: "authz.denied",
            actor: who.kind === "user" ? { type: "user", id: who.userId } : { type: who.kind === "system" ? "system" : "anonymous" },
            outcome: "denied",
            ipHash: ipHashOf(keys, input.ip),
            requestId: input.requestId,
            metadata: { permission, scope: "id" in scope ? `${scope.type}:${scope.id}` : "global", code },
            occurredAt: now(),
          }),
        );
      },
    });
  }

  const anonymous = (input: AuthenticateInput, setCookies: readonly string[] = []): AuthenticatedRequest => ({
    context: build(input, ANONYMOUS),
    setCookies,
    rotatedCookie: null,
    rotationDue: false,
  });

  return {
    /** Turns the request's cookie into a RequestContext. Never throws for a bad or expired cookie. */
    async authenticate(input: AuthenticateInput): Promise<AuthenticatedRequest> {
      const token = readSessionCookie(input.cookieHeader, cookie);
      if (!token) return anonymous(input);
      const at = now();
      // A render may have been requested with the token a renewal has just replaced.
      const session = await runInTransaction(pool, (tx) => resolveSession(tx.db, keys, token, at, { acceptReplaced: input.rotate === false }));
      if (!session) return anonymous(input, [buildClearCookie(cookie)]);

      const setCookies: string[] = [];
      let rotatedCookie: SessionCookieWrite | null = null;
      let sessionId = session.sessionId;
      const due = shouldRotate(session, at);
      const mayRotate = input.rotate !== false;
      if (due && mayRotate) {
        const issued = await runInTransaction(pool, (tx) =>
          rotateSession(tx.db, keys, session, at, { userAgent: input.userAgent ?? null, ipHash: ipHashOf(keys, input.ip) }),
        );
        if (issued) {
          sessionId = issued.sessionId;
          setCookies.push(buildSessionCookie(cookie, issued.token, issued.expiresAt, at));
          rotatedCookie = sessionCookieWrite(cookie, issued.token, issued.expiresAt, at);
        } else {
          // Another request rotated it first; this token is dead now.
          return anonymous(input, [buildClearCookie(cookie)]);
        }
      }
      return {
        context: build(input, { kind: "user", userId: session.userId, sessionId }),
        setCookies,
        rotatedCookie,
        rotationDue: due && !mayRotate,
      };
    },

    /** The cookie that delivers a session issued by login. */
    sessionCookie(issued: { readonly token: string; readonly expiresAt: Date }): SessionCookieWrite {
      return sessionCookieWrite(cookie, issued.token, issued.expiresAt, now());
    },

    /** Ends the current session. Returns the cookie that clears it from the browser. */
    async logout(context: RequestContext): Promise<{ setCookies: readonly string[] }> {
      if (context.actor.kind === "user") {
        const { sessionId } = context.actor;
        await runInTransaction(pool, (tx) => endSession(tx.db, { sessionId, now: now(), ipHash: ipHashOf(keys, context.ip), requestId: context.requestId }));
      }
      return { setCookies: [buildClearCookie(cookie)] };
    },

    /**
     * Ends the session the browser presents, and returns the cookie that clears it. It starts from
     * the token and not from a RequestContext: if another tab has just renewed the session, the
     * presented token is already dead, and this still ends the session that replaced it.
     */
    async endPresentedSession(input: Pick<AuthenticateInput, "cookieHeader" | "requestId" | "ip">): Promise<SessionCookieWrite> {
      const token = readSessionCookie(input.cookieHeader, cookie);
      if (token) {
        await runInTransaction(pool, async (tx) => {
          const sessionId = await findSessionId(tx.db, keys, token);
          if (sessionId) await endSession(tx.db, { sessionId, now: now(), ipHash: ipHashOf(keys, input.ip), requestId: input.requestId });
        });
      }
      return clearCookieWrite(cookie);
    },
  };
}
