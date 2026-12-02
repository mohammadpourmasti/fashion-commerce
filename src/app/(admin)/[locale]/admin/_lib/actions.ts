"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { renewSession, signIn, signOut } from "@/composition/staff-session";
import { getIdentity, type SessionCookieWrite } from "@/modules/identity";
import { defaultLocale, isLocale, type Locale } from "@/shared/i18n/config";

import type { LoginState, SignOutState } from "./login-state";
import { logUnavailable, requestFacts, siteUrl } from "./request";

// Root params cannot be read in a Server Action, so the form names its locale; anything else falls back.
function localeOf(form: FormData): Locale {
  const value = form.get("locale");
  return typeof value === "string" && isLocale(value) ? value : defaultLocale;
}

async function writeCookie(cookie: SessionCookieWrite): Promise<void> {
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

export async function signInAction(_previous: LoginState, form: FormData): Promise<LoginState> {
  const submitted = form.get("email");
  // Sent back so the field keeps its value; the password never is.
  const email = typeof submitted === "string" ? submitted.slice(0, 254) : "";

  let result: Awaited<ReturnType<typeof signIn>>;
  try {
    const identity = getIdentity();
    const facts = await requestFacts(identity.cookiePolicy.name);
    result = await signIn(identity, siteUrl, facts, { email: submitted, password: form.get("password") });
  } catch (error) {
    logUnavailable(error);
    return { status: "unavailable", email };
  }

  if (result.status === "throttled") return { status: "throttled", email, retryAfterSeconds: result.retryAfterSeconds };
  if (result.status !== "ok") return { status: result.status, email };
  await writeCookie(result.cookie);
  // Always the admin's own start page: there is no "next" parameter, so nothing can redirect elsewhere.
  redirect(`/${localeOf(form)}/admin`);
}

export async function signOutAction(_previous: SignOutState, form: FormData): Promise<SignOutState> {
  let cleared: SessionCookieWrite | null;
  try {
    const identity = getIdentity();
    cleared = await signOut(identity, siteUrl, await requestFacts(identity.cookiePolicy.name));
  } catch (error) {
    // The session could not be revoked, so the cookie stays and the form says that sign-out failed.
    logUnavailable(error);
    return { failed: true };
  }
  if (!cleared) return { failed: true };
  await writeCookie(cleared);
  redirect(`/${localeOf(form)}/admin/login`);
}

/** Called by the open page when its session is due for renewal. Safe to call at any time. */
export async function renewSessionAction(): Promise<void> {
  try {
    const identity = getIdentity();
    const renewed = await renewSession(identity, siteUrl, await requestFacts(identity.cookiePolicy.name));
    if (renewed) await writeCookie(renewed);
  } catch (error) {
    logUnavailable(error);
  }
}
