"use client";

import Link from "next/link";
import { cartSubtotalAgainst, lineKey, MAX_LINE_QUANTITY } from "@/shared/cart/cart-lines";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ButtonLink, Container, Heading } from "@/shared/ui";
import { HangerIcon } from "../icons";
import { ProductArt } from "./product-art";
import { priceText, shopHref } from "./product-tile";
import { cartCatalogOf, colorOf, type ShopCatalog } from "./shop-view";
import { useCart } from "./storage";

/** The bag page. `catalog` is every product the shop sells, built on the server (ADR-036). */
export function CartView({ catalog, locale, copy, empty }: { catalog: ShopCatalog; locale: Locale; copy: Dictionary["shop"]; empty: Dictionary["cart"] }) {
  const { lines, setQuantity, remove } = useCart(catalog);
  const number = new Intl.NumberFormat(localeMeta[locale].intl);

  if (lines === null) return <p className="py-24 text-center text-muted">{copy.loading}</p>;
  if (lines.length === 0) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <HangerIcon width="40" height="40" className="text-champagne" />
        <Heading as="h1" className="mt-5">{empty.emptyTitle}</Heading>
        <div className="mt-8">
          <ButtonLink href={`/${locale}/women`}>{copy.continue}</ButtonLink>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-10 sm:py-14">
      <Heading as="h1">{copy.bagTitle}</Heading>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="divide-y divide-espresso/15 border-y border-espresso/15">
          {lines.map((line) => {
            const product = catalog[line.productId]!;
            const key = lineKey(line);
            const name = product.name[locale];
            return (
              <li key={key} className="flex gap-4 py-5">
                <Link href={shopHref(locale, product.id)} className="shrink-0" aria-label={name}>
                  <ProductArt shape={product.shape} fill={colorOf(product, line.color)?.hex} className="aspect-[4/5] w-24 sm:w-28" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link href={shopHref(locale, product.id)} className="font-medium hover:underline">{name}</Link>
                  <p className="mt-1 text-sm text-stone-ink">
                    {copy.color}: {colorOf(product, line.color)?.name[locale]} · {copy.model}: {product.models[line.model]![locale]} · {copy.size}:{" "}
                    {line.size === "one" ? copy.oneSize : <bdi>{line.size}</bdi>}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                    <div role="group" aria-label={`${copy.quantity}: ${name}`} className="flex items-center border border-espresso/20">
                      <button type="button" aria-label={copy.decrease} disabled={line.quantity <= 1} onClick={() => setQuantity(key, line.quantity - 1)} className="size-10 disabled:opacity-30">−</button>
                      <span className="w-8 text-center tabular-nums">{number.format(line.quantity)}</span>
                      <button type="button" aria-label={copy.increase} disabled={line.quantity >= MAX_LINE_QUANTITY} onClick={() => setQuantity(key, line.quantity + 1)} className="size-10 disabled:opacity-30">+</button>
                    </div>
                    <button type="button" onClick={() => remove(key)} className="min-h-10 text-sm underline underline-offset-4">{copy.remove}</button>
                    <p className="ms-auto font-medium">{priceText(locale, product.priceMinor * line.quantity)}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <aside className="bg-sand p-6">
          <p className="flex items-center justify-between gap-4 text-lead font-medium">
            <span>{copy.subtotal}</span>
            <span>{priceText(locale, cartSubtotalAgainst(lines, cartCatalogOf(catalog)).amountMinor)}</span>
          </p>
          <p className="mt-3 text-sm text-stone-ink">{copy.shippingNote}</p>
          <ButtonLink href={`/${locale}/checkout`} className="mt-6 w-full justify-center">{copy.checkout}</ButtonLink>
          <p className="mt-3 text-sm text-stone-ink">{copy.checkoutSoon}</p>
          <Link href={`/${locale}/women`} className="mt-5 inline-block text-sm underline underline-offset-4">{copy.continue}</Link>
          <p className="mt-5 border-t border-espresso/15 pt-4 text-xs text-stone-ink">{copy.demoNote}</p>
        </aside>
      </div>
    </Container>
  );
}
