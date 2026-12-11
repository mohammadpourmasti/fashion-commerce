import Image from "next/image";
import Link from "next/link";
import type { CardOffer } from "@/composition/shop-offers";
import type { ProductCard as ProductCardData } from "@/modules/catalog";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { thumbKeyOf } from "@/shared/storage/storage";
import { PriceLine } from "./price-line";
import { productHref } from "./product-url";

/**
 * Reusable product card (ADR-045): the main picture, brand, name, price, offered colours and a "sold
 * out" mark, linking to the product page. A product without a picture shows the neutral brand frame;
 * campaign photography never stands in for a product photo. Pictures are our own WebP files, served
 * as they are (`unoptimized`): the 480 px copy made at upload is the right size for a card.
 */
export function ProductCard({ product, offer, locale, dict }: { product: ProductCardData; offer?: CardOffer | null; locale: Locale; dict: Dictionary }) {
  const copy = dict.productPage;
  const label = product.image?.alt ?? product.name;
  return (
    <Link href={productHref(locale, product.slug)} className="art-frame group block">
      <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-sand">
        {product.image ? (
          <Image src={`/media/${thumbKeyOf(product.image.storageKey)}`} alt={label} fill unoptimized sizes="(min-width: 1024px) 22vw, (min-width: 768px) 30vw, 46vw" className="object-cover" />
        ) : (
          <span role="img" aria-label={`${dict.categoryPage.imagePending}: ${product.name}`} className="size-2 rotate-45 bg-champagne" />
        )}
        {offer?.soldOut ? <span className="absolute start-2 top-2 bg-ivory/90 px-2 py-1 text-sm font-medium text-espresso">{copy.soldOut}</span> : null}
      </div>
      <div className="mt-4 text-center">
        {product.brand ? <p className="eyebrow">{product.brand.name}</p> : null}
        <h3 className="mt-1 font-display text-title text-espresso group-hover:underline group-hover:decoration-champagne group-hover:underline-offset-4">{product.name}</h3>
        {offer ? (
          <PriceLine amountMinor={offer.fromMinor} wasMinor={offer.wasMinor} isRange={offer.isRange} locale={locale} copy={copy} className="mt-1" />
        ) : (
          <p className="mt-1 text-sm text-stone-ink">{copy.noPrice}</p>
        )}
        {product.colors.length ? (
          <ul aria-label={dict.categoryPage.colors} className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {product.colors.map((c) => (
              <li key={c.valueId} className="flex items-center gap-1.5 text-sm text-muted">
                {c.swatchHex ? <span aria-hidden className="inline-block size-3.5 rounded-full border border-line" style={{ backgroundColor: c.swatchHex }} /> : null}
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Link>
  );
}
