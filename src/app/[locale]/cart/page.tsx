import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { demoStoreEnabled } from "../_components/shop/demo-enabled";
import { CartView } from "../_components/shop/cart-view";
import { demoShopCatalog } from "../_components/shop/demo-views";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink } from "@/shared/ui";
import { StatePage } from "../_components/state-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).cart.title };
}

/** In development and preview this is the demo cart (ADR-036); in production it is an honest empty state. */
async function Content() {
  await connection();
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  if (demoStoreEnabled()) return <CartView catalog={demoShopCatalog()} locale={locale} copy={dict.shop} empty={dict.cart} />;
  return (
    <StatePage
      eyebrow={dict.cart.title}
      title={dict.cart.emptyTitle}
      body={dict.cart.emptyBody}
      actions={<ButtonLink href={`/${locale}`}>{dict.cart.cta}</ButtonLink>}
    />
  );
}

export default function CartPage() {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Content />
    </Suspense>
  );
}
