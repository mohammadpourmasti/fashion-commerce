"use client";

import { useRouter } from "next/navigation";
import { Fragment, useId, useRef, useState } from "react";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { formatMoney, money } from "@/shared/money/money";
import { Button, ButtonLink, Container, Heading } from "@/shared/ui";
import { placeOrderAction, requestCodeAction, verifyCodeAction } from "../../_actions/order-actions";
import { emptyBag, useBag } from "./bag";
import { lineProblem, Totals, useQuote } from "./bag-view";

const FIELDS = ["name", "phone", "city", "address", "postalCode", "note"] as const;
type Field = (typeof FIELDS)[number];
type Values = Record<Field, string>;
const blank: Values = { name: "", phone: "", city: "", address: "", postalCode: "", note: "" };

const inputs: Record<Field, { autoComplete: string; inputMode?: "tel" | "numeric"; ltr?: boolean; wide?: boolean; rows?: number; maxLength: number }> = {
  name: { autoComplete: "name", wide: true, maxLength: 120 },
  phone: { autoComplete: "tel", inputMode: "tel", ltr: true, wide: true, maxLength: 20 },
  city: { autoComplete: "address-level2", maxLength: 120 },
  postalCode: { autoComplete: "postal-code", inputMode: "numeric", ltr: true, maxLength: 12 },
  address: { autoComplete: "street-address", wide: true, rows: 3, maxLength: 500 },
  note: { autoComplete: "off", wide: true, rows: 2, maxLength: 500 },
};

/** Which field each problem belongs to; the rest are shown above the button. */
const fieldOf: Readonly<Record<string, Field>> = { name_required: "name", invalid_phone: "phone", verification_required: "phone", city_required: "city", address_required: "address", invalid_postal_code: "postalCode" };

/** 43 random URL-safe characters: the order's secret link, and what makes a repeated send the same order. */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

/** Where the order is delivered, and the button that places it (ADR-048). */
export function CheckoutForm({ locale, copy, empty, verifyPhone }: { locale: Locale; copy: Dictionary["order"]; empty: Dictionary["cart"]; verifyPhone: boolean }) {
  const items = useBag();
  const { state, retry } = useQuote(locale, items);
  const router = useRouter();
  const id = useId();
  const token = useRef<string | null>(null);
  const [values, setValues] = useState<Values>(blank);
  const [codes, setCodes] = useState<readonly string[]>([]);
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState(false);
  // Confirming the mobile number with an SMS code (ADR-049): the ticket is what the order is placed with.
  const [ticket, setTicket] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [typedCode, setTypedCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [codeNote, setCodeNote] = useState<{ readonly kind: "info" | "error"; readonly text: string } | null>(null);
  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl);
  const price = (minor: number) => formatMoney(money(minor, "IRR"), { locale: intl });
  const words = copy.errors as Readonly<Record<string, string>>;
  const say = (code: string): string => words[code] ?? words.unavailable ?? "";

  if (placed) return <p role="status" className="py-24 text-center text-muted">{copy.opening}</p>;
  if (items === null || (items.length > 0 && state.status === "loading")) return <p role="status" className="py-24 text-center text-muted">{copy.loading}</p>;
  if (items.length === 0) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <Heading as="h1" className="text-espresso">{empty.emptyTitle}</Heading>
        <div className="mt-8">
          <ButtonLink href={`/${locale}`}>{empty.cta}</ButtonLink>
        </div>
      </Container>
    );
  }
  if (state.status !== "ready") {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <p role="alert" className="text-stone-ink">{copy.errors.unavailable}</p>
        <Button className="mt-6" onClick={retry}>{copy.retry}</Button>
      </Container>
    );
  }

  const { quote } = state;
  const blocked = quote.lines.some((line) => line.problem !== null);

  const sendCode = async () => {
    if (checking) return;
    setChecking(true);
    setCodeNote(null);
    setCodes(codes.filter((c) => fieldOf[c] !== "phone"));
    const result = await requestCodeAction(values.phone).catch(() => ({ ok: false as const, codes: ["unavailable"] }));
    setChecking(false);
    if (result.ok) {
      setCodeSent(true);
      setCodeNote({ kind: "info", text: copy.verify.sent });
      // The code field appears with the next render.
      setTimeout(() => document.getElementById(`${id}-code`)?.focus(), 0);
    } else if (result.codes.includes("invalid_phone")) {
      setCodes(["invalid_phone"]);
      document.getElementById(`${id}-phone`)?.focus();
    } else {
      setCodeNote({ kind: "error", text: say(result.codes[0] ?? "unavailable") });
    }
  };

  const checkCode = async () => {
    if (checking) return;
    setChecking(true);
    setCodeNote(null);
    const result = await verifyCodeAction(values.phone, typedCode).catch(() => ({ ok: false as const, codes: ["unavailable"] }));
    setChecking(false);
    if (result.ok) {
      setTicket(result.ticket);
      setCodeSent(false);
      setTypedCode("");
      setTimeout(() => document.getElementById(`${id}-verified`)?.focus(), 0);
    } else {
      setCodeNote({ kind: "error", text: say(result.codes[0] ?? "unavailable") });
      document.getElementById(`${id}-code`)?.focus();
    }
  };

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setCodes([]);
    token.current ??= newToken();
    let result: Awaited<ReturnType<typeof placeOrderAction>>;
    try {
      result = await placeOrderAction({ token: token.current, customer: values, items, expectedTotalMinor: quote.totalMinor, verification: verifyPhone ? ticket : null });
    } catch {
      result = { ok: false, codes: ["unavailable"] };
    }
    if (result.ok) {
      setPlaced(true);
      emptyBag();
      router.push(`/${locale}/orders/${token.current}`);
      return;
    }
    setSending(false);
    setCodes(result.codes);
    if (result.codes.includes("verification_required")) setTicket(null);
    // Prices or stock moved under the shopper: show them the bag as it is now.
    if (result.codes.some((c) => c === "price_changed" || c === "not_enough_stock" || c === "item_unavailable")) retry();
    const first = FIELDS.find((f) => result.ok === false && result.codes.some((c) => fieldOf[c] === f));
    if (first) document.getElementById(`${id}-${first}`)?.focus();
  };

  const general = codes.filter((c) => !fieldOf[c]);
  return (
    <Container className="py-8 sm:py-12">
      <Heading as="h1" level="title" className="text-espresso">{copy.checkoutTitle}</Heading>
      <p className="mt-4 max-w-prose text-sm text-stone-ink">{copy.checkoutIntro}</p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
        <form
          noValidate
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map((field) => {
              const { autoComplete, inputMode, ltr, wide, rows, maxLength } = inputs[field];
              const code = codes.find((c) => fieldOf[c] === field);
              const shared = {
                id: `${id}-${field}`,
                value: values[field],
                onChange: (e: { target: { value: string } }) => {
                  setValues({ ...values, [field]: e.target.value });
                  setCodes(codes.filter((c) => fieldOf[c] !== field));
                  if (field === "phone") {
                    // A confirmation belongs to the number it was made for.
                    setTicket(null);
                    setCodeSent(false);
                    setTypedCode("");
                    setCodeNote(null);
                  }
                },
                autoComplete,
                maxLength,
                required: field !== "note",
                "aria-invalid": Boolean(code),
                "aria-describedby": code ? `${id}-${field}-error` : undefined,
                className: cn("mt-1 w-full border bg-ivory px-3 text-base", rows ? "py-2" : "min-h-12", ltr && "rtl:text-right", code ? "border-danger" : "border-espresso/25"),
              };
              return (
                <Fragment key={field}>
                <div className={cn(wide && "sm:col-span-2")}>
                  <label htmlFor={`${id}-${field}`} className="block text-sm">{copy.fields[field]}</label>
                  {rows ? <textarea {...shared} rows={rows} /> : <input {...shared} inputMode={inputMode} dir={ltr ? "ltr" : undefined} />}
                  {code ? <p id={`${id}-${field}-error`} role="alert" className="mt-1 text-sm text-danger">{say(code)}</p> : null}
                </div>
                {field === "phone" && verifyPhone ? (
                  <div className="sm:col-span-2">
                    {ticket ? (
                      <p id={`${id}-verified`} tabIndex={-1} role="status" className="text-sm text-espresso outline-none"><span aria-hidden="true">✓ </span>{copy.verify.verified}</p>
                    ) : (
                      <div className="space-y-3">
                        <Button type="button" variant="secondary" onClick={() => void sendCode()} disabled={checking || values.phone.trim() === ""}>
                          {codeSent ? copy.verify.resend : copy.verify.send}
                        </Button>
                        {codeSent ? (
                          <div>
                            <label htmlFor={`${id}-code`} className="block text-sm">{copy.verify.codeLabel}</label>
                            <div className="mt-1 flex gap-3">
                              <input
                                id={`${id}-code`}
                                value={typedCode}
                                onChange={(e) => setTypedCode(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void checkCode();
                                  }
                                }}
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                dir="ltr"
                                maxLength={8}
                                aria-invalid={codeNote?.kind === "error" ? true : undefined}
                                aria-describedby={codeNote ? `${id}-code-note` : undefined}
                                className="min-h-12 w-40 border border-espresso/25 bg-ivory px-3 text-base tracking-widest rtl:text-right"
                              />
                              <Button type="button" onClick={() => void checkCode()} disabled={checking || typedCode.trim() === ""}>{copy.verify.check}</Button>
                            </div>
                          </div>
                        ) : null}
                        {codeNote ? <p id={`${id}-code-note`} role={codeNote.kind === "error" ? "alert" : "status"} className={cn("text-sm", codeNote.kind === "error" ? "text-danger" : "text-stone-ink")}>{codeNote.text}</p> : null}
                      </div>
                    )}
                  </div>
                ) : null}
                </Fragment>
              );
            })}
          </div>
          {general.length > 0 ? (
            <div role="alert" className="mt-6 space-y-1 border border-danger px-4 py-3 text-sm text-danger">
              {general.map((code) => (
                <p key={code}>{say(code)}</p>
              ))}
            </div>
          ) : null}
          {blocked ? <p role="status" className="mt-6 text-sm text-danger">{copy.fixBag}</p> : null}
          <Button type="submit" disabled={sending || blocked} className="mt-8 w-full justify-center">{sending ? copy.placing : copy.place}</Button>
          <p className="mt-3 text-xs text-stone-ink">{copy.placeHint}</p>
        </form>
        <aside aria-labelledby={`${id}-summary`} className="bg-sand p-6 lg:sticky lg:top-28">
          <h2 id={`${id}-summary`} className="text-sm font-medium">{copy.summary}</h2>
          <ul className="mt-3 divide-y divide-espresso/15">
            {quote.lines.map((line) => {
              const problem = lineProblem(line, copy, number);
              return (
                <li key={line.variantId} className="py-3 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="min-w-0">
                      <bdi>{line.name}</bdi>
                      {line.options ? <span className="text-stone-ink"> · {line.options}</span> : null}
                      <span className="text-stone-ink"> × {number.format(line.quantity)}</span>
                    </span>
                    {line.problem === "gone" ? null : <span className="shrink-0">{price(line.unitMinor * line.quantity)}</span>}
                  </div>
                  {problem ? <p className="mt-1 text-danger">{problem}</p> : null}
                </li>
              );
            })}
          </ul>
          <div className="mt-4">
            <Totals quote={quote} copy={copy} price={price} />
          </div>
          <ButtonLink href={`/${locale}/cart`} variant="secondary" className="mt-6 w-full justify-center">{copy.editBag}</ButtonLink>
        </aside>
      </div>
    </Container>
  );
}
