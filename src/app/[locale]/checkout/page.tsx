import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { orderingTerms } from "@/composition/shop-orders";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { CheckoutForm } from "../_components/orders/checkout-form";
import { CheckoutView } from "../_components/shop/checkout-view";
import { demoStoreEnabled } from "../_components/shop/demo-enabled";
import { demoShopCatalog } from "../_components/shop/demo-views";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).checkout.title, robots: { index: false } };
}

/** While the shop takes orders this is the real checkout (ADR-048); otherwise the sample one, where allowed (ADR-036). */
async function Content() {
  await connection();
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const terms = await orderingTerms();
  if (terms.open) return <CheckoutForm locale={locale} copy={dict.order} empty={dict.cart} verifyPhone={terms.verifyPhone} />;
  if (!demoStoreEnabled()) notFound();
  return <CheckoutView catalog={demoShopCatalog()} locale={locale} copy={dict.checkout} shop={dict.shop} empty={dict.cart} />;
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Content />
    </Suspense>
  );
}
