"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui";
import { addToBag } from "./orders/bag";
import { PriceLine } from "./price-line";
import { chosenVariant, fitting, optionAvailable, picturesFor, priceOf, startingSelection, type ChoiceAxis, type ChoicePrice, type ChoiceStock, type ChoiceVariant, type Selection } from "./shop-choices";

export interface Picture {
  readonly id: string;
  readonly src: string;
  readonly thumb: string;
  readonly alt: string;
  readonly colorValueId: string | null;
  readonly width: number;
  readonly height: number;
}

const option = "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 border px-3 text-center text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-espresso";
const optionState = (on: boolean, available: boolean) => (on ? "border-espresso bg-espresso text-ivory" : cn("border-espresso/20 hover:border-espresso", !available && "text-stone-ink line-through decoration-stone-ink/60"));

/**
 * The real product page's pictures and choices (ADR-045): a gallery that follows the picked colour, the
 * colour and size (or other) choices, the price of what is picked, and whether it is in stock. The
 * title and the description arrive as server-rendered `header` and `details`. While the shop takes
 * orders (`order`, ADR-048) the picked combination can be put in the bag; otherwise the page says that
 * ordering is not open.
 */
export function ProductChoices({
  axes,
  variants,
  prices,
  stock,
  pictures,
  locale,
  copy,
  header,
  details,
  order,
}: {
  axes: readonly ChoiceAxis[];
  variants: readonly ChoiceVariant[];
  prices: Readonly<Record<string, ChoicePrice | undefined>>;
  stock: Readonly<Record<string, ChoiceStock | undefined>>;
  pictures: readonly Picture[];
  locale: Locale;
  copy: Dictionary["productPage"];
  header: ReactNode;
  details: ReactNode;
  order: { readonly slug: string; readonly copy: Dictionary["order"] } | null;
}) {
  const [added, setAdded] = useState<"added" | "full" | null>(null);
  const [selection, setSelection] = useState<Selection>(() => startingSelection(axes));
  const [view, setView] = useState(0);
  const group = useId();
  const number = new Intl.NumberFormat(localeMeta[locale].intl);

  const colorAxis = axes.find((a) => a.kind === "color");
  const shown = picturesFor(pictures, colorAxis ? selection[colorAxis.id] : undefined);
  const current = shown[Math.min(view, shown.length - 1)];

  const chosen = chosenVariant(axes, variants, selection);
  const candidates = fitting(variants, selection);
  // While a choice is open the price is "from" the cheapest combination that can be bought, as on the card.
  const buyable = candidates.filter((v) => (stock[v.id]?.state ?? "out") !== "out");
  const quote = chosen ? (prices[chosen.id] ? { price: prices[chosen.id]!, isRange: false } : null) : priceOf(buyable.length > 0 ? buyable : candidates, prices);
  const availability = chosen ? (stock[chosen.id] ?? { state: "out" as const }) : null;
  const allOut = candidates.length > 0 && candidates.every((v) => (stock[v.id]?.state ?? "out") === "out");

  const pick = (axisId: string, valueId: string) => {
    setSelection((s) => ({ ...s, [axisId]: valueId }));
    setAdded(null);
    if (axisId === colorAxis?.id) setView(0);
  };

  let note: string;
  if (axes.length > 0 && chosen === null && axes.every((a) => selection[a.id] !== undefined)) note = copy.notOffered;
  else if (availability === null) note = allOut ? copy.soldOut : copy.chooseOptions;
  else if (availability.state === "out") note = copy.soldOut;
  else if (availability.state === "low") note = copy.lowStock.replace("{count}", number.format(availability.left));
  else note = copy.inStock;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      <div className="lg:sticky lg:top-24">
        {current ? (
          <div className="flex flex-col gap-3 sm:flex-row">
            {shown.length > 1 ? (
              <ul aria-label={copy.pictures} className="order-2 grid grid-cols-4 gap-2 sm:order-1 sm:flex sm:w-16 sm:shrink-0 sm:flex-col lg:w-20">
                {shown.map((p, i) => (
                  <li key={p.id}>
                    <button type="button" aria-pressed={p.id === current.id} aria-label={`${copy.picture} ${number.format(i + 1)}`} onClick={() => setView(i)} className={cn("relative block aspect-[3/4] w-full", p.id === current.id ? "border-2 border-espresso" : "border-2 border-transparent")}>
                      <Image src={p.thumb} alt="" fill unoptimized sizes="80px" className="object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="relative order-1 aspect-[3/4] min-w-0 flex-1 overflow-hidden bg-sand sm:order-2">
              <Image src={current.src} alt={current.alt} fill unoptimized priority sizes="(min-width: 1024px) 45vw, 92vw" className="object-cover" />
            </div>
          </div>
        ) : (
          <div role="img" aria-label={copy.noPicture} className="flex aspect-[3/4] w-full items-center justify-center bg-sand">
            <span aria-hidden className="size-2 rotate-45 bg-champagne" />
          </div>
        )}
      </div>

      <div>
        {header}
        <div role="status" className="mt-3 min-h-14">
          {quote ? (
            <PriceLine amountMinor={quote.price.amountMinor} wasMinor={quote.price.wasMinor} isRange={quote.isRange} locale={locale} copy={copy} align="start" className="text-lead" />
          ) : (
            <p className="text-lead text-stone-ink">{copy.noPrice}</p>
          )}
          {quote?.price.discountName ? (
            <p className="mt-1 text-sm text-plum">
              {copy.discountLabel}: {quote.price.discountName}
            </p>
          ) : null}
          <p className={cn("mt-1 text-sm", availability?.state === "out" || (availability === null && allOut) ? "text-danger" : "text-stone-ink")}>{note}</p>
        </div>

        {axes.map((axis) => (
          <fieldset key={axis.id} className="mt-6">
            <legend className="text-sm font-medium">
              {axis.kind === "color" ? copy.color : axis.kind === "size" ? copy.size : axis.name}
              {selection[axis.id] ? <span className="font-normal text-stone-ink">: {axis.values.find((v) => v.id === selection[axis.id])?.label}</span> : null}
            </legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {axis.values.map((v) => {
                const available = optionAvailable(axis.id, v.id, variants, selection, prices, stock);
                const on = selection[axis.id] === v.id;
                return (
                  <label key={v.id} className={cn(option, optionState(on, available))}>
                    <input type="radio" name={`${axis.id}-${group}`} className="sr-only" checked={on} onChange={() => pick(axis.id, v.id)} />
                    {axis.kind === "color" && v.swatchHex ? <span aria-hidden className="inline-block size-4 rounded-full border border-line" style={{ backgroundColor: v.swatchHex }} /> : null}
                    <span dir={axis.kind === "size" ? "ltr" : undefined}>{v.label}</span>
                    {available ? null : <span className="text-xs">({copy.soldOut})</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}

        {order ? (
          <div className="mt-6 border-t border-espresso/15 pt-5">
            <Button
              type="button"
              className="w-full justify-center"
              disabled={!chosen || !prices[chosen.id] || (availability?.state ?? "out") === "out"}
              onClick={() => chosen && setAdded(addToBag(order.slug, chosen.id) ? "added" : "full")}
            >
              {order.copy.addToBag}
            </Button>
            <div role="status" className="mt-2 text-sm">
              {added === "added" ? (
                <p className="flex flex-wrap items-center gap-x-4">
                  {order.copy.added}
                  <Link href={`/${locale}/cart`} prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-4">
                    {order.copy.viewBag}
                  </Link>
                </p>
              ) : added === "full" ? (
                <p className="text-danger">{order.copy.bagFull}</p>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-stone-ink">{order.copy.payNote}</p>
          </div>
        ) : (
          <p className="mt-6 border-t border-espresso/15 pt-4 text-sm text-stone-ink">{copy.ordering}</p>
        )}
        <div className="mt-6">{details}</div>
      </div>
    </div>
  );
}
