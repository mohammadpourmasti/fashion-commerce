import { Fragment } from "react";
import { demoStoreEnabled } from "@/app/[locale]/_components/shop/demo-enabled";
import { ProductArt } from "@/app/[locale]/_components/shop/product-art";
import { demoColors, demoProducts, demoSizes, demoTypes, type DemoCollection } from "@/modules/commerce";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { formatMoney, money } from "@/shared/money/money";
import { adminCard, StatusBadge } from "./admin-ui";

const collections: readonly DemoCollection[] = ["women", "children", "accessories", "underwear"];

/**
 * The store's made-up sample products, shown the way the shop shows them, so the panel can be judged
 * before the product tools exist. Server-only, read-only and, like the demo storefront (ADR-036),
 * limited to development and the private preview: elsewhere it renders nothing.
 */
export function SampleProducts({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  if (!demoStoreEnabled()) return null;
  const copy = dict.admin.samples;

  return (
    <section aria-labelledby="sample-products-title" className="mt-12">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="sample-products-title" className="text-headline">{copy.title}</h2>
        <StatusBadge>{copy.badge}</StatusBadge>
      </div>
      <p className="mt-3 max-w-prose text-muted">{copy.note}</p>
      {collections.map((collection) => (
        <div key={collection} className="mt-8 border-t border-champagne-soft pt-6">
          <h3 className="text-title text-wine">{dict.nav[collection]}</h3>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {demoProducts
              .filter((product) => product.collection === collection)
              .map((product) => {
                const sizes: readonly string[] = demoSizes[product.sizeScale];
                return (
                  <li key={product.id} className={`${adminCard} flex min-w-0 flex-col overflow-hidden`}>
                    <ProductArt shape={product.shape} fill={demoColors[product.colors[0]!].hex} className="aspect-[4/5] w-full" />
                    <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                      <h4 className="text-sm font-medium break-words">{product.name[locale]}</h4>
                      <p className="text-xs text-muted">{demoTypes[product.shape][locale]}</p>
                      <p className="text-sm font-medium">{formatMoney(money(product.priceMinor, "IRR"), { locale: localeMeta[locale].intl })}</p>
                      {/* Each swatch is followed by its name, so colour is never the only cue. */}
                      <ul aria-label={copy.colors} className="flex flex-wrap gap-x-3 gap-y-1">
                        {product.colors.map((color) => (
                          <li key={color} className="flex items-center gap-1.5 text-xs text-muted">
                            <span aria-hidden="true" className="size-3 rounded-full border border-line" style={{ backgroundColor: demoColors[color].hex }} />
                            {demoColors[color].name[locale]}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-auto pt-1 text-xs text-muted">
                        {copy.sizes}:{" "}
                        {sizes[0] === "one" ? (
                          dict.shop.oneSize
                        ) : (
                          // Lines break only between sizes: "10-11" cut at its hyphen would read as two sizes.
                          <bdi dir="ltr">
                            {sizes.map((size, i) => (
                              <Fragment key={size}>
                                <span className="whitespace-nowrap">{i < sizes.length - 1 ? `${size} ·` : size}</span>{" "}
                              </Fragment>
                            ))}
                          </bdi>
                        )}
                      </p>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </section>
  );
}
