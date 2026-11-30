import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { CheckoutView } from "../_components/shop/checkout-view";
import { demoStoreEnabled } from "../_components/shop/demo-enabled";
import { demoShopCatalog } from "../_components/shop/demo-views";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).checkout.title, robots: { index: false } };
}

/** The sample checkout (ADR-036). Real ordering and payment belong to the commerce phase. */
async function Content() {
  await connection();
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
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
