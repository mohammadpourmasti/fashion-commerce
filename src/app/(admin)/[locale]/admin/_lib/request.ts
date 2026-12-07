import { randomUUID } from "node:crypto";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { findAdminSection, visibleSections, type AdminSection, type AdminSectionKey } from "@/composition/admin-sections";
import { presentedCookie, type RequestFacts } from "@/composition/staff-session";
import { publicEnv } from "@/config/env";
import { getIdentity } from "@/modules/identity";
import { describeError } from "@/shared/db/describe-error";
import { AuthorizationError, type RequestContext } from "@/shared/kernel/authorization";
import { getLocale } from "@/shared/i18n/server";

/**
 * The admin's data access layer (ADR-037). Server-only. Every page asks here for its own access;
 * none relies on a layout, because layouts do not run again on navigation.
 */

export const siteUrl = publicEnv.NEXT_PUBLIC_SITE_URL;

/**
 * Request facts for identity. `ip` stays null until a trusted reverse proxy is configured:
 * X-Forwarded-For can be forged, and trusting it would let an attacker escape login throttling.
 * Without it, all attempts on one account share one counter.
 */
export async function requestFacts(cookieName: string): Promise<RequestFacts> {
  const [h, jar] = await Promise.all([headers(), cookies()]);
  return {
    cookieHeader: presentedCookie(h.get("cookie"), cookieName, jar.get(cookieName)?.value),
    origin: h.get("origin"),
    referer: h.get("referer"),
    secFetchSite: h.get("sec-fetch-site"),
    userAgent: h.get("user-agent"),
    requestId: randomUUID(),
    ip: null,
  };
}

/** Logs only what `describeError` allows: never the error itself, its message, the query or the request. */
export function logUnavailable(error: unknown): void {
  console.error("[admin] access check unavailable:", describeError(error));
}

export interface StaffAccess {
  readonly context: RequestContext;
  readonly name: string;
  readonly sections: readonly AdminSectionKey[];
  /** The browser should renew the session through a Server Action; a render cannot set cookies. */
  readonly renewalDue: boolean;
}

type Loaded = { readonly status: "staff"; readonly access: StaffAccess } | { readonly status: "anonymous" | "unavailable" };

/**
 * Once per request. Fails closed: when access cannot be checked, nothing is shown.
 * For reading only (renders and metadata). A Server Action that changes something must not use this
 * or `requireStaff`: they accept a session token that was replaced moments ago (ADR-039).
 */
export const loadAccess = cache(async (): Promise<Loaded> => {
  // Never during prerendering. Outside the try block, because Next.js signals through what it throws.
  await connection();
  try {
    const identity = getIdentity();
    const { context, rotationDue } = await identity.authenticate({ ...(await requestFacts(identity.cookiePolicy.name)), rotate: false });
    if (context.actor.kind !== "user") return { status: "anonymous" };
    const [self, sections] = await Promise.all([identity.users.getSelf(context), visibleSections(context)]);
    // Disabled between the two reads.
    if (!self) return { status: "anonymous" };
    return { status: "staff", access: { context, name: self.displayName ?? self.email, sections, renewalDue: rotationDue } };
  } catch (error) {
    logUnavailable(error);
    return { status: "unavailable" };
  }
});

/** The signed-in user's access, or null when it cannot be checked. Anonymous visitors go to the sign-in page. */
export async function requireStaff(): Promise<StaffAccess | null> {
  const [locale, loaded] = await Promise.all([getLocale(), loadAccess()]);
  if (loaded.status === "anonymous") redirect(`/${locale}/admin/login`);
  return loaded.status === "staff" ? loaded.access : null;
}

export type SectionAccess = { readonly status: "allowed"; readonly section: AdminSection } | { readonly status: "denied" | "missing" | "unavailable" };

/** Authorizes one section. A refusal is written to the audit log by the request context. */
export async function authorizeSection(access: StaffAccess, key: string): Promise<SectionAccess> {
  const section = findAdminSection(key);
  if (!section) return { status: "missing" };
  try {
    await access.context.authorize(section.permission);
    return { status: "allowed", section };
  } catch (error) {
    if (error instanceof AuthorizationError) return { status: "denied" };
    logUnavailable(error);
    return { status: "unavailable" };
  }
}
