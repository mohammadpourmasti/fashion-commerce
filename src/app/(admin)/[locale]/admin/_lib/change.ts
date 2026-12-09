import { cookies } from "next/headers";
import { refresh } from "next/cache";

import { authorizeStaffChange } from "@/composition/staff-session";
import { getIdentity } from "@/modules/identity";
import { defaultLocale, isLocale, type Locale } from "@/shared/i18n/config";
import { dictionaries, type Dictionary } from "@/shared/i18n/dictionaries";
import { AuthorizationError, type RequestContext } from "@/shared/kernel/authorization";

import { failed, issueMessages, type ChangeState, type Issue } from "./change-state";
import { logUnavailable, requestFacts, siteUrl } from "./request";

/** Root params cannot be read in a Server Action, so each form names its locale; anything else falls back. */
export function localeOf(form: FormData): Locale {
  const value = form.get("locale");
  return typeof value === "string" && isLocale(value) ? value : defaultLocale;
}

type Outcome = { readonly ok: true } | { readonly ok: false; readonly issues: readonly Issue[] };

/**
 * Every change made from the panel goes through here (server-only):
 *   the request must come from this site and carry a live session (authorizeStaffChange),
 *   the work runs as that person, and the module service checks the permission and validates,
 *   problems come back as plain sentences in the form's language,
 *   and a success re-renders the page so it shows the new data.
 * Nothing that went wrong is ever shown raw: an unexpected error is logged without details.
 */
export async function runChange<O extends Outcome>(
  form: FormData,
  work: (context: RequestContext, dict: Dictionary) => Promise<O>,
  done: (dict: Dictionary) => string,
  next?: (outcome: Extract<O, { ok: true }>) => string,
): Promise<ChangeState> {
  const dict = dictionaries[localeOf(form)];
  const copy = dict.admin.changes;
  try {
    const identity = getIdentity();
    const change = await authorizeStaffChange(identity, siteUrl, await requestFacts(identity.cookiePolicy.name));
    if (change.status !== "ok") return failed(copy, [change.status === "refused" ? copy.refused : copy.signedOut]);
    if (change.cookie) (await cookies()).set(change.cookie.name, change.cookie.value, change.cookie.options);

    const outcome = await work(change.context, dict);
    if (!outcome.ok) return failed(copy, issueMessages(outcome.issues, copy));
    refresh();
    return { ok: true, message: done(dict), ...(next ? { next: next(outcome as Extract<O, { ok: true }>) } : {}) };
  } catch (error) {
    if (error instanceof AuthorizationError) return failed(copy, [copy.denied]);
    logUnavailable(error);
    return failed(copy, [copy.unavailable]);
  }
}

/** A form field as trimmed text; anything that is not text counts as empty. */
export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}
