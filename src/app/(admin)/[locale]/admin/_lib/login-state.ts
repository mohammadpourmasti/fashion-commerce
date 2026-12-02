import type { Dictionary } from "@/shared/i18n/dictionaries";

/** What the sign-in form shows after a submission. A "use server" file may only export functions, so it lives here. */
export type LoginState =
  | { readonly status: "idle"; readonly email: string }
  | { readonly status: "invalid_input" | "invalid_credentials" | "refused" | "unavailable"; readonly email: string }
  | { readonly status: "throttled"; readonly email: string; readonly retryAfterSeconds: number };

/** Null until a sign-out fails. A successful one leaves the page. */
export type SignOutState = { readonly failed: true } | null;

export const INITIAL_LOGIN_STATE: LoginState = { status: "idle", email: "" };

/**
 * The message for a state, or null when there is nothing to say. Waits are rounded up: to at least two seconds,
 * so the text is always plural, and to whole minutes from two minutes on.
 */
export function loginMessage(state: LoginState, copy: Dictionary["admin"]["login"], intl: string): string | null {
  const number = new Intl.NumberFormat(intl);
  switch (state.status) {
    case "idle":
      return null;
    case "invalid_input":
      return copy.invalidInput;
    case "invalid_credentials":
      return copy.invalidCredentials;
    case "refused":
      return copy.refused;
    case "unavailable":
      return copy.unavailable;
    case "throttled":
      return state.retryAfterSeconds < 120
        ? copy.throttledSeconds.replace("{count}", number.format(Math.max(2, Math.ceil(state.retryAfterSeconds))))
        : copy.throttledMinutes.replace("{count}", number.format(Math.ceil(state.retryAfterSeconds / 60)));
  }
}
