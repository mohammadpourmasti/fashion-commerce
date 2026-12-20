"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui";
import { reportMyPaymentAction } from "../../_actions/account-actions";
import { reportPaymentAction } from "../../_actions/order-actions";

function CopyButton({ text, label, done, failed }: { text: string; label: string; done: string; failed: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <button
      type="button"
      onClick={() => {
        if (!navigator.clipboard) return setResult("failed");
        void navigator.clipboard.writeText(text).then(
          () => setResult("copied"),
          () => setResult("failed"),
        );
      }}
      className="min-h-11 border border-espresso/25 px-4 text-sm hover:border-espresso"
    >
      <span aria-live="polite">{result === "copied" ? done : result === "failed" ? failed : label}</span>
    </button>
  );
}

type Amount = { readonly toman: string; readonly rial: string; readonly tomanDigits: string; readonly rialDigits: string };

/**
 * The card to pay to and the field for the bank's tracking number (ADR-048). Without `payTo` and
 * `amount` it is the field alone, for a shopper who paid and came back after the time ran out.
 */
export function PaymentStep({ target, payTo, amount, copy }: { target: { readonly token: string } | { readonly number: number }; payTo: { cardNumber: string; holderName: string; bankName: string } | null; amount: Amount | null; copy: Dictionary["order"] }) {
  const id = useId();
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const words = copy.errors as Readonly<Record<string, string>>;

  return (
    <section aria-labelledby={`${id}-title`} className="mt-8 border border-champagne bg-white p-5 sm:p-6">
      <h2 id={`${id}-title`} className="text-title text-espresso">{payTo ? copy.payTitle : copy.lateTitle}</h2>
      {payTo && amount ? (
      <dl className="mt-5 space-y-5">
        <div>
          <dt className="text-sm text-stone-ink">{copy.payAmount}</dt>
          <dd className="mt-1">
            <span className="block text-lead font-medium">{amount.toman}</span>
            <span className="mt-1 block text-sm">{amount.rial}</span>
            <span className="mt-1 block text-xs text-stone-ink">{copy.payUnitHint}</span>
            <span className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={amount.rialDigits} label={copy.copyRial} done={copy.copied} failed={copy.copyFailed} />
              <CopyButton text={amount.tomanDigits} label={copy.copyToman} done={copy.copied} failed={copy.copyFailed} />
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-stone-ink">{copy.payCard}</dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <bdi dir="ltr" className="text-lead font-medium tabular-nums">{payTo.cardNumber.replace(/(\d{4})(?=\d)/g, "$1 ")}</bdi>
            <CopyButton text={payTo.cardNumber} label={copy.copyCard} done={copy.copied} failed={copy.copyFailed} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-stone-ink">{copy.payHolder}</dt>
          <dd className="mt-1">
            <bdi>{payTo.holderName}</bdi>
            {payTo.bankName ? <span className="text-stone-ink"> · <bdi>{payTo.bankName}</bdi></span> : null}
          </dd>
        </div>
      </dl>
      ) : null}
      <form
        noValidate
        method="post"
        className={payTo ? "mt-6 border-t border-espresso/15 pt-5" : "mt-5"}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          setCode(null);
          start(async () => {
            const result = await ("token" in target ? reportPaymentAction(target.token, reference) : reportMyPaymentAction(target.number, reference)).catch(() => ({ ok: false as const, codes: ["unavailable"] }));
            if (result.ok) router.refresh();
            else setCode(result.codes[0] ?? "unavailable");
          });
        }}
      >
        <label htmlFor={`${id}-reference`} className="block text-sm font-medium">{copy.referenceLabel}</label>
        <p id={`${id}-hint`} className="mt-1 text-xs text-stone-ink">{copy.referenceHint}</p>
        <input
          id={`${id}-reference`}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
            setCode(null);
          }}
          dir="ltr"
          autoComplete="off"
          maxLength={60}
          required
          aria-invalid={code === "invalid_reference"}
          aria-describedby={`${id}-hint${code ? ` ${id}-error` : ""}`}
          className={cn("mt-2 min-h-12 w-full border bg-ivory px-3 text-base rtl:text-right", code ? "border-danger" : "border-espresso/25")}
        />
        {code ? <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-danger">{words[code] ?? words.unavailable}</p> : null}
        <Button type="submit" disabled={pending} className="mt-4 w-full justify-center">{pending ? copy.sending : copy.paid}</Button>
      </form>
    </section>
  );
}
