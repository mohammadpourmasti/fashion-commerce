"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Button } from "@/shared/ui";

import { signInCustomerAction } from "../../_actions/account-actions";
import { requestCodeAction } from "../../_actions/order-actions";

/** Sign in with a code texted to the mobile number (ADR-050): the number, then the code. */
export function SignInForm({ copy, words }: { copy: Dictionary["account"]; words: Dictionary["order"]["errors"] }) {
  const id = useId();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ readonly kind: "info" | "error"; readonly text: string } | null>(null);
  const say = (codes: readonly string[]): string => (words as Readonly<Record<string, string>>)[codes[0] ?? "unavailable"] ?? words.unavailable;

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const result = await requestCodeAction(phone).catch(() => ({ ok: false as const, codes: ["unavailable"] }));
    setBusy(false);
    if (result.ok) {
      setSent(true);
      setNote({ kind: "info", text: copy.codeSent });
      setTimeout(() => document.getElementById(`${id}-code`)?.focus(), 0);
    } else {
      setNote({ kind: "error", text: say(result.codes) });
      if (result.codes.includes("invalid_phone")) document.getElementById(`${id}-phone`)?.focus();
    }
  };

  const signIn = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const result = await signInCustomerAction(phone, code).catch(() => ({ ok: false as const, codes: ["unavailable"] }));
    if (result.ok) {
      router.refresh();
      return;
    }
    setBusy(false);
    setNote({ kind: "error", text: say(result.codes) });
    setTimeout(() => document.getElementById(`${id}-code`)?.focus(), 0);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void (sent ? signIn() : send());
      }}
      className="mx-auto mt-8 w-full max-w-sm space-y-5 text-start"
    >
      <div>
        <label htmlFor={`${id}-phone`} className="block text-sm font-medium">{copy.phoneLabel}</label>
        <input
          id={`${id}-phone`}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setSent(false);
            setCode("");
            setNote(null);
          }}
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          maxLength={20}
          aria-describedby={note ? `${id}-note` : undefined}
          className="mt-1 min-h-12 w-full border border-espresso/25 bg-ivory px-3 text-base rtl:text-right"
        />
      </div>
      {sent ? (
        <div>
          <label htmlFor={`${id}-code`} className="block text-sm font-medium">{copy.codeLabel}</label>
          <input
            id={`${id}-code`}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            maxLength={8}
            aria-invalid={note?.kind === "error" ? true : undefined}
            aria-describedby={note ? `${id}-note` : undefined}
            className="mt-1 min-h-12 w-40 border border-espresso/25 bg-ivory px-3 text-base tracking-widest rtl:text-right"
          />
        </div>
      ) : null}
      {note ? (
        <p id={`${id}-note`} role={note.kind === "error" ? "alert" : "status"} className={note.kind === "error" ? "text-sm text-danger" : "text-sm text-stone-ink"}>
          {note.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {sent ? (
          <Button type="submit" disabled={busy || code.trim() === ""}>
            {copy.signIn}
          </Button>
        ) : null}
        <Button type={sent ? "button" : "submit"} variant={sent ? "secondary" : "primary"} onClick={sent ? () => void send() : undefined} disabled={busy || phone.trim() === ""}>
          {sent ? copy.resendCode : copy.sendCode}
        </Button>
      </div>
    </form>
  );
}
