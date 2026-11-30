import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { demoStoreEnabled } from "../_components/shop/demo-enabled";
import { WishlistView } from "../_components/shop/wishlist-view";
import { demoShopCatalog } from "../_components/shop/demo-views";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink } from "@/shared/ui";
import { StatePage } from "../_components/state-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).cart.title };
}

/** In development and preview this is the demo wishlist (ADR-036); in production it is an honest empty state. */
async function Content() {
  await connection();
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  if (demoStoreEnabled()) return <WishlistView catalog={demoShopCatalog()} locale={locale} copy={dict.shop} text={dict.wishlist} />;
  return (
    <StatePage
      eyebrow={dict.wishlist.title}
      title={dict.wishlist.emptyTitle}
      body={dict.wishlist.emptyBody}
      actions={<ButtonLink href={`/${locale}`}>{dict.wishlist.cta}</ButtonLink>}
    />
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Content />
    </Suspense>
  );
}
