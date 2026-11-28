"use client";

import Link from "next/link";
import { demoColors, type DemoProduct } from "@/modules/commerce";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { formatMoney, money } from "@/shared/money/money";
import { ProductArt } from "./product-art";
import { WishButton } from "./wish-button";

export const shopHref = (locale: Locale, id: string) => `/${locale}/shop/${id}`;

export const priceText = (locale: Locale, amountMinor: number) => formatMoney(money(amountMinor, "IRR"), { locale: localeMeta[locale].intl });

/** A product without photography: outline frame, name, price and colours, with a wishlist heart. */
export function ProductTile({ product, locale, copy }: { product: DemoProduct; locale: Locale; copy: Dictionary["shop"] }) {
  const name = product.name[locale];
  return (
    <div className="relative">
      <Link href={shopHref(locale, product.id)} className="group block">
        <span className="relative block">
          <ProductArt shape={product.shape} color={product.colors[0]} className="aspect-[4/5] w-full" />
          <span className="absolute inset-x-0 bottom-2 text-center text-xs text-stone-ink">{copy.imageSoon}</span>
        </span>
        <span className="mt-3 block text-center text-sm font-medium group-hover:underline group-hover:underline-offset-4">{name}</span>
        <span className="mt-1 block text-center text-sm text-stone-ink">{priceText(locale, product.priceMinor)}</span>
        <span className="mt-2 flex justify-center gap-1.5">
          {product.colors.map((c) => (
            <span key={c} title={demoColors[c].name[locale]} className="size-3 rounded-full border border-espresso/20" style={{ backgroundColor: demoColors[c].hex }} />
          ))}
        </span>
      </Link>
      <WishButton id={product.id} name={name} save={copy.save} unsave={copy.unsave} className="absolute end-1 top-1" />
    </div>
  );
}
