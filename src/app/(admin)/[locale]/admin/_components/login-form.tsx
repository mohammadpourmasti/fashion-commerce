"use client";

import { useActionState, useEffect, useRef } from "react";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { INITIAL_LOGIN_STATE, loginMessage, type LoginState } from "../_lib/login-state";
import { SubmitButton } from "./submit-button";

const field = "mt-2 block h-12 w-full rounded-control border border-stone bg-white px-4 text-start text-base text-espresso aria-invalid:border-danger";

/** Email and password. A browser without JavaScript can post it too, but the panel itself needs JavaScript. */
export function LoginForm({ action, locale, copy }: { action: (state: LoginState, form: FormData) => Promise<LoginState>; locale: Locale; copy: Dictionary["admin"]["login"] }) {
  const [state, submit] = useActionState(action, INITIAL_LOGIN_STATE);
  const message = loginMessage(state, copy, localeMeta[locale].intl);
  const invalid = state.status === "invalid_input" || state.status === "invalid_credentials";
  const alert = useRef<HTMLParagraphElement>(null);

  // Each answer is a new object, so a repeated failure moves focus to the message again.
  useEffect(() => {
    if (state.status !== "idle") alert.current?.focus();
  }, [state]);

  return (
    <form action={submit} className="mt-8 space-y-5">
      <input type="hidden" name="locale" value={locale} />
      {message ? (
        <p ref={alert} id="login-message" role="alert" tabIndex={-1} className="rounded-control border border-danger bg-white px-4 py-3 text-sm text-danger">
          {message}
        </p>
      ) : null}
      <div>
        <label htmlFor="login-email" className="text-sm font-medium">{copy.email}</label>
        <input
          // React resets a form after its action, so the key makes it start again from the email that was sent.
          key={state.email}
          id="login-email"
          name="email"
          type="email"
          dir="ltr"
          autoComplete="username"
          required
          maxLength={254}
          defaultValue={state.email}
          aria-invalid={invalid || undefined}
          aria-describedby={message ? "login-message" : undefined}
          className={field}
        />
      </div>
      <div>
        <label htmlFor="login-password" className="text-sm font-medium">{copy.password}</label>
        <input
          id="login-password"
          name="password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          required
          maxLength={1024}
          aria-invalid={invalid || undefined}
          aria-describedby={message ? "login-message" : undefined}
          className={field}
        />
      </div>
      <SubmitButton label={copy.submit} pendingLabel={copy.submitting} variant="wine" className="w-full" />
    </form>
  );
}
