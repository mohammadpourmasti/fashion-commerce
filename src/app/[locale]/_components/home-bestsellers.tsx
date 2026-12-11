import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { loadCardOffers } from "@/composition/shop-offers";
import { findDemoProduct } from "@/modules/commerce";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Container } from "@/shared/ui";
import { getCatalog } from "./catalog";
import { ProductCard } from "./product-card";
import { demoSummary } from "./shop/demo-views";
import { ProductArt } from "./shop/product-art";
import { ProductTile } from "./shop/product-tile";
import { shopShowsDemo } from "./shop/shop-mode";

const SLOTS = ["blazer", "dress", "bag", "knit", "trousers"] as const;
const DEMO_PICKS = ["w-blazer", "w-dress", "a-bag", "w-knit", "w-trousers"];

const itemClass = "w-[62%] shrink-0 sm:w-[34%] lg:w-auto";

function Row({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ul className="swipe-row -mx-4 mt-8 flex gap-4 overflow-x-auto px-4 sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0" tabIndex={0} aria-label={label}>
      {children}
    </ul>
  );
}

function EmptySlots({ copy }: { copy: Dictionary["home"]["bestsellers"] }) {
  return (
    <>
      <p className="mt-2 text-center text-sm text-stone-ink">{copy.note}</p>
      <Row label={copy.title}>
        {SLOTS.map((slot) => (
          <li key={slot} className={itemClass}>
            <ProductArt shape={slot} className="aspect-[4/5]" />
            <h3 className="mt-3 text-center text-sm font-medium">{copy[slot]}</h3>
            <p className="text-center text-xs text-stone-ink">{copy.soon}</p>
          </li>
        ))}
      </Row>
    </>
  );
}

/** The newest published products with their prices, or null when there are none or they cannot be read. */
async function loadNewest(locale: Locale) {
  try {
    const result = await getCatalog().storefront.listProducts({ locale, page: 1, pageSize: 5 });
    if (!result.ok || result.value.items.length === 0) return null;
    return { items: result.value.items, offers: await loadCardOffers(result.value.items) };
  } catch (error) {
    console.error("[storefront] new products unavailable:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby="bestsellers-title" className="bg-ivory">
      <Container className="py-10 sm:py-14">
        <div className="flex items-center justify-center gap-5">
          <span className="h-px w-12 bg-champagne sm:w-24" aria-hidden="true" />
          <h2 id="bestsellers-title" className="font-display text-title">
            {title}
          </h2>
          <span className="h-px w-12 bg-champagne sm:w-24" aria-hidden="true" />
        </div>
        {children}
      </Container>
    </section>
  );
}

async function Content({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await connection();
  const copy = dict.home.bestsellers;
  if (await shopShowsDemo()) {
    return (
      <Section title={copy.title}>
        <p className="mt-2 text-center text-sm text-stone-ink">{dict.shop.demoNote}</p>
        <Row label={copy.title}>
          {DEMO_PICKS.flatMap((id) => findDemoProduct(id) ?? []).map((product) => (
            <li key={product.id} className={itemClass}>
              <ProductTile product={demoSummary(product)} locale={locale} copy={dict.shop} />
            </li>
          ))}
        </Row>
      </Section>
    );
  }
  const newest = await loadNewest(locale);
  if (!newest) {
    return (
      <Section title={copy.title}>
        <EmptySlots copy={copy} />
      </Section>
    );
  }
  return (
    <Section title={copy.newTitle}>
      <Row label={copy.newTitle}>
        {newest.items.map((product) => (
          <li key={product.id} className={itemClass}>
            <ProductCard product={product} offer={newest.offers.get(product.id)} locale={locale} dict={dict} />
          </li>
        ))}
      </Row>
    </Section>
  );
}

/**
 * The row under the hero. There is no sales data yet, so it is never called "best sellers" with real
 * products: it shows the newest published ones, titled "New in" (ADR-045). In development and preview, while
 * nothing is published, it shows a hand-picked set of sample products (ADR-036); in production with
 * no products, clearly marked empty slots.
 */
export function HomeBestsellers({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  return (
    <Suspense
      fallback={
        <Section title={dict.home.bestsellers.title}>
          <EmptySlots copy={dict.home.bestsellers} />
        </Section>
      }
    >
      <Content locale={locale} dict={dict} />
    </Suspense>
  );
}
