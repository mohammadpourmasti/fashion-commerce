"use client";

import { findDemoProduct } from "@/modules/commerce";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ButtonLink, Container, Heading } from "@/shared/ui";
import { HangerIcon } from "../icons";
import { catalogGrid } from "./catalog-grid";
import { CatalogTile } from "./catalog-tile";
import { useWishlist } from "./storage";

export function WishlistView({ locale, copy, text }: { locale: Locale; copy: Dictionary["shop"]; text: Dictionary["wishlist"] }) {
  const { ids } = useWishlist();
  if (ids === null) return <p className="py-24 text-center text-muted">{copy.loading}</p>;
  if (ids.length === 0) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <HangerIcon width="40" height="40" className="text-champagne" />
        <Heading as="h1" className="mt-5">{text.emptyTitle}</Heading>
        <div className="mt-8">
          <ButtonLink href={`/${locale}/women`}>{copy.continue}</ButtonLink>
        </div>
      </Container>
    );
  }
  return (
    <Container className="py-10 sm:py-14">
      <Heading as="h1" className="text-center">{text.title}</Heading>
      <ul className={`${catalogGrid} mt-8`}>
        {ids.map((id) => (
          <li key={id} className="min-w-0">
            <CatalogTile product={findDemoProduct(id)!} locale={locale} copy={copy} />
          </li>
        ))}
      </ul>
    </Container>
  );
}
