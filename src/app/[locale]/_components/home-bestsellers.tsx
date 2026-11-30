import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { findDemoProduct } from "@/modules/commerce";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Container } from "@/shared/ui";
import { demoStoreEnabled } from "./shop/demo-enabled";
import { demoSummary } from "./shop/demo-views";
import { ProductArt } from "./shop/product-art";
import { ProductTile } from "./shop/product-tile";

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

async function Items({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await connection();
  if (!demoStoreEnabled()) return <EmptySlots copy={dict.home.bestsellers} />;
  return (
    <>
      <p className="mt-2 text-center text-sm text-stone-ink">{dict.shop.demoNote}</p>
      <Row label={dict.home.bestsellers.title}>
        {DEMO_PICKS.flatMap((id) => findDemoProduct(id) ?? []).map((product) => (
          <li key={product.id} className={itemClass}>
            <ProductTile product={demoSummary(product)} locale={locale} copy={dict.shop} />
          </li>
        ))}
      </Row>
    </>
  );
}

/**
 * The "best sellers" row. There is no sales data yet. In development and preview it shows a hand-picked
 * set of demo products (ADR-036); in production, clearly marked empty slots until the catalogue exists.
 */
export function HomeBestsellers({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const copy = dict.home.bestsellers;
  return (
    <section aria-labelledby="bestsellers-title" className="bg-ivory">
      <Container className="py-10 sm:py-14">
        <div className="flex items-center justify-center gap-5">
          <span className="h-px w-12 bg-champagne sm:w-24" aria-hidden="true" />
          <h2 id="bestsellers-title" className="font-display text-title">
            {copy.title}
          </h2>
          <span className="h-px w-12 bg-champagne sm:w-24" aria-hidden="true" />
        </div>
        <Suspense fallback={<EmptySlots copy={copy} />}>
          <Items locale={locale} dict={dict} />
        </Suspense>
      </Container>
    </section>
  );
}
