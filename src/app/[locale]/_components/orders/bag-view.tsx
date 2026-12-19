"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { BagLine, BagQuote } from "@/composition/shop-orders";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { formatMoney, money } from "@/shared/money/money";
import { Button, ButtonLink, Container, Heading } from "@/shared/ui";
import { quoteBagAction } from "../../_actions/order-actions";
import { productHref } from "../product-url";
import { BAG_QUANTITY_MAX, removeFromBag, setQuantity, useBag, type BagItem } from "./bag";

type State = { readonly status: "loading" } | { readonly status: "failed" } | { readonly status: "ready"; readonly items: readonly BagItem[]; readonly quote: BagQuote };

/** The server's prices and availability for what the browser holds, read again whenever the bag changes. */
export function useQuote(locale: Locale, items: readonly BagItem[] | null) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!items || items.length === 0) return;
    let stale = false;
    quoteBagAction(locale, items)
      .then((result) => {
        if (!stale) setState(result.ok ? { status: "ready", items, quote: result.quote } : { status: "failed" });
      })
      .catch(() => {
        if (!stale) setState({ status: "failed" });
      });
    return () => {
      stale = true;
    };
  }, [locale, items, attempt]);
  return { state, retry: () => setAttempt((n) => n + 1) };
}

export function lineProblem(line: BagLine, copy: Dictionary["order"], number: Intl.NumberFormat): string | null {
  if (line.problem === "gone") return copy.lineGone;
  if (line.problem === "out") return copy.lineOut;
  if (line.problem === "short") return copy.lineShort.replace("{count}", number.format(line.left ?? 0));
  return null;
}

/** The bag for real products (ADR-048). */
export function BagView({ locale, copy, empty }: { locale: Locale; copy: Dictionary["order"]; empty: Dictionary["cart"] }) {
  const items = useBag();
  const { state, retry } = useQuote(locale, items);
  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl);
  const price = (minor: number) => formatMoney(money(minor, "IRR"), { locale: intl });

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
  return (
    <Container className="py-8 sm:py-12">
      <Heading as="h1" level="title" className="text-espresso">{empty.title}</Heading>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="divide-y divide-espresso/15 border-y border-espresso/15">
          {quote.lines.map((line) => {
            const problem = lineProblem(line, copy, number);
            return (
              <li key={line.variantId} className="flex gap-4 py-5">
                <div className="relative aspect-[3/4] w-20 shrink-0 overflow-hidden bg-sand sm:w-24">
                  {line.image ? <Image src={line.image} alt="" fill unoptimized sizes="96px" className="object-cover" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  {line.slug ? (
                    <Link href={productHref(locale, line.slug)} className="font-medium underline-offset-4 hover:underline">
                      <bdi>{line.name}</bdi>
                    </Link>
                  ) : null}
                  {line.options ? <p className="mt-1 text-sm text-stone-ink">{line.options}</p> : null}
                  {line.problem !== "gone" ? <p className="mt-1 text-sm">{price(line.unitMinor)}</p> : null}
                  {problem ? <p role="status" className="mt-1 text-sm text-danger">{problem}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {line.problem !== "gone" && line.problem !== "out" ? (
                      <label className="flex items-center gap-2 text-sm">
                        {copy.quantity}
                        <select value={line.quantity} onChange={(e) => setQuantity(line.variantId, Number(e.target.value))} className="min-h-11 border border-espresso/25 bg-ivory px-3 text-base">
                          {Array.from({ length: BAG_QUANTITY_MAX }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {number.format(n)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <button type="button" onClick={() => removeFromBag(line.variantId)} className="min-h-11 px-2 text-sm text-stone-ink underline underline-offset-4">
                      {copy.remove}
                      <span className="sr-only"> {line.name}</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <aside className="bg-sand p-6 lg:sticky lg:top-28">
          <Totals quote={quote} copy={copy} price={price} />
          {blocked ? (
            <p className="mt-6 text-sm text-danger">{copy.fixBag}</p>
          ) : (
            <ButtonLink href={`/${locale}/checkout`} prefetch={false} className="mt-6 w-full justify-center">{copy.toCheckout}</ButtonLink>
          )}
        </aside>
      </div>
    </Container>
  );
}

export function Totals({ quote, copy, price }: { quote: BagQuote; copy: Dictionary["order"]; price: (minor: number) => string }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between gap-4">
        <dt>{copy.subtotal}</dt>
        <dd>{price(quote.subtotalMinor)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt>{copy.shipping}</dt>
        <dd>{quote.shippingMinor === 0 ? copy.freeShipping : price(quote.shippingMinor)}</dd>
      </div>
      <div className="flex justify-between gap-4 border-t border-espresso/15 pt-3 text-base font-medium">
        <dt>{copy.total}</dt>
        <dd>{price(quote.totalMinor)}</dd>
      </div>
    </dl>
  );
}
