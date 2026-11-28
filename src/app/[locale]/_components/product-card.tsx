import Link from "next/link";
import type { ProductCard as ProductCardData } from "@/modules/catalog";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { productHref } from "./product-url";

/**
 * Reusable product card: image frame, brand, name, offered colours, link to the product page.
 * Price and availability are deliberately absent until the commerce and inventory modules exist.
 *
 * The image frame is a neutral brand placeholder: catalog media only has an opaque storage key
 * (no public URL adapter yet, ADR-030), and campaign photography must never stand in for a
 * product photo.
 */
export function ProductCard({ product, locale, dict }: { product: ProductCardData; locale: Locale; dict: Dictionary }) {
  return (
    <Link href={productHref(locale, product.slug)} className="art-frame group block">
      <div
        role="img"
        aria-label={product.image?.alt ?? `${dict.categoryPage.imagePending}: ${product.name}`}
        className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-sand"
      >
        <span className="size-2 rotate-45 bg-champagne" aria-hidden="true" />
      </div>
      <div className="mt-4 text-center">
        {product.brand ? <p className="eyebrow">{product.brand.name}</p> : null}
        <h3 className="mt-1 font-display text-title text-espresso group-hover:underline group-hover:decoration-champagne group-hover:underline-offset-4">{product.name}</h3>
        {product.colors.length ? (
          <ul aria-label={dict.categoryPage.colors} className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {product.colors.map((c) => (
              <li key={c.valueId} className="flex items-center gap-1.5 text-sm text-muted">
                {c.swatchHex ? (
                  <span aria-hidden className="inline-block size-3.5 rounded-full border border-line" style={{ backgroundColor: c.swatchHex }} />
                ) : null}
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Link>
  );
}
