"use client";

import { useActionState, useEffect, useRef } from "react";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { SignOutState } from "../_lib/login-state";
import { SubmitButton } from "./submit-button";

type Props = {
  action: (state: SignOutState, form: FormData) => Promise<SignOutState>;
  locale: Locale;
  copy: Pick<Dictionary["admin"], "signOut" | "signingOut" | "signOutFailed">;
};

/** Signs out, or says that it did not work, so nobody leaves a device believing they are signed out. */
export function SignOutForm({ action, locale, copy }: Props) {
  const [state, submit] = useActionState(action, null);
  const alert = useRef<HTMLParagraphElement>(null);

  // Each failure is a new object, so a repeated one moves focus to the message again.
  useEffect(() => {
    if (state) alert.current?.focus();
  }, [state]);

  return (
    <form action={submit} className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
      <input type="hidden" name="locale" value={locale} />
      <SubmitButton label={copy.signOut} pendingLabel={copy.signingOut} variant="inverse" />
      {state ? (
        <p ref={alert} id="sign-out-message" role="alert" tabIndex={-1} className="rounded-control border border-danger bg-ivory px-4 py-2 text-sm text-danger">
          {copy.signOutFailed}
        </p>
      ) : null}
    </form>
  );
}
