"use client";

import Link from "next/link";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ProductArt } from "./product-art";
import { priceText, shopHref } from "./product-tile";
import type { ProductSummary } from "./shop-view";
import { WishButton } from "./wish-button";

/** A tall catalogue card: picture area to the edges, then name, price and colour count. */
export function CatalogTile({ product, locale, copy }: { product: ProductSummary; locale: Locale; copy: Dictionary["shop"] }) {
  const name = product.name[locale];
  const extra = product.colors.length - 1;
  return (
    <div className="relative">
      <Link href={shopHref(locale, product.id)} className="group block">
        <span className="relative block overflow-hidden bg-sand">
          <ProductArt shape={product.shape} fill={product.colors[0]?.hex} className="aspect-[2/3] w-full transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
          <span className="absolute inset-x-0 bottom-3 text-center text-xs text-stone-ink">{copy.imageSoon}</span>
        </span>
        <span className="block px-3 pt-3">
          <span className="block truncate text-sm group-hover:underline group-hover:underline-offset-4">{name}</span>
          <span className="mt-1 block text-sm font-medium">{priceText(locale, product.priceMinor)}</span>
          {extra > 0 ? (
            <span className="mt-1 block text-xs text-stone-ink">
              +{new Intl.NumberFormat(localeMeta[locale].intl).format(extra)} {extra === 1 ? copy.moreColor : copy.moreColors}
            </span>
          ) : null}
        </span>
      </Link>
      <WishButton id={product.id} name={name} save={copy.save} unsave={copy.unsave} className="absolute end-1 top-1" />
    </div>
  );
}
