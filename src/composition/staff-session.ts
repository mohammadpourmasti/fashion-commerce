import { z } from "zod";

import { checkCsrf, type Identity, type SessionCookieWrite } from "@/modules/identity";
import type { RequestContext } from "@/shared/kernel/authorization";

/**
 * Staff sign-in, sign-out and session renewal (ADR-037), free of any framework so they can be
 * tested against a real database. The admin's Server Actions only collect the request's facts,
 * call these functions and write the returned cookie.
 */

/** What the server knows about a request. Nothing here comes from a form field. */
export interface RequestFacts {
  /** The session cookie as a `name=value` header, or null. See `presentedCookie`. */
  readonly cookieHeader: string | null;
  readonly origin: string | null;
  readonly referer: string | null;
  readonly secFetchSite: string | null;
  readonly userAgent: string | null;
  readonly requestId: string;
  readonly ip: string | null;
}

/** Same-origin check for every state-changing call, in addition to the framework's own. */
function sameOrigin(facts: RequestFacts, siteUrl: string): boolean {
  return checkCsrf({ method: "POST", origin: facts.origin, referer: facts.referer, secFetchSite: facts.secFetchSite, siteUrl }).ok;
}

/**
 * The session cookie to authenticate with. `current` is the framework's view, which inside a
 * Server Action already includes a cookie written earlier in the same request (a renewed session),
 * while the raw header still holds the old one. A name that appears twice in the header is
 * ambiguous and refused, as `readSessionCookie` does.
 */
export function presentedCookie(rawHeader: string | null, name: string, current: string | undefined): string | null {
  const sent = (rawHeader ?? "").split(";").filter((part) => part.slice(0, Math.max(part.indexOf("="), 0)).trim() === name).length;
  if (sent > 1 || !current) return null;
  return `${name}=${current}`;
}

// Bounds only: identity decides what a valid email or password is. The limits match its own.
const credentialsSchema = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(1024),
});

export type SignInResult =
  | { readonly status: "ok"; readonly cookie: SessionCookieWrite }
  | { readonly status: "refused" | "invalid_input" | "invalid_credentials" }
  | { readonly status: "throttled"; readonly retryAfterSeconds: number };

/** Signs in. A successful sign-in also ends the session this browser already had, in one transaction. */
export async function signIn(identity: Identity, siteUrl: string, facts: RequestFacts, input: unknown): Promise<SignInResult> {
  if (!sameOrigin(facts, siteUrl)) return { status: "refused" };
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid_input" };

  const result = await identity.login({ ...parsed.data, ip: facts.ip, userAgent: facts.userAgent, requestId: facts.requestId, cookieHeader: facts.cookieHeader });
  if (!result.ok) {
    return result.reason === "throttled"
      ? { status: "throttled", retryAfterSeconds: result.retryAfterSeconds }
      : { status: "invalid_credentials" };
  }
  return { status: "ok", cookie: identity.sessionCookie(result) };
}

/**
 * Revokes the session on the server. Returns the cookie that removes it from the browser, or null
 * when the request was refused. Throws when the session cannot be revoked, so no cookie is written.
 */
export async function signOut(identity: Identity, siteUrl: string, facts: RequestFacts): Promise<SessionCookieWrite | null> {
  if (!sameOrigin(facts, siteUrl)) return null;
  return identity.endPresentedSession(facts);
}

/**
 * Renews a session that is due for rotation. Returns null when there is nothing to write. When two
 * tabs renew at once only one wins, and the loser must not clear the cookie: the browser shares it
 * between tabs, so clearing it would sign out the tab that won.
 */
export async function renewSession(identity: Identity, siteUrl: string, facts: RequestFacts): Promise<SessionCookieWrite | null> {
  if (!sameOrigin(facts, siteUrl)) return null;
  return (await identity.authenticate(facts)).rotatedCookie;
}

export type StaffChange =
  | { readonly status: "ok"; readonly context: RequestContext; readonly cookie: SessionCookieWrite | null }
  | { readonly status: "refused" | "anonymous" };

/**
 * The context for a Server Action that changes something. The request must come from this site,
 * and the session must be live: a token replaced moments ago is not accepted here (ADR-039). A
 * renewal due now happens here, and the caller writes the returned cookie. Permissions are checked
 * by the module service that does the work.
 */
export async function authorizeStaffChange(identity: Identity, siteUrl: string, facts: RequestFacts): Promise<StaffChange> {
  if (!sameOrigin(facts, siteUrl)) return { status: "refused" };
  const { context, rotatedCookie } = await identity.authenticate({ ...facts, rotate: true });
  if (context.actor.kind !== "user") return { status: "anonymous" };
  return { status: "ok", context, cookie: rotatedCookie };
}
