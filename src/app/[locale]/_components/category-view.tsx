import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container } from "@/shared/ui";
import { collectionBody, collectionName, collections, type CollectionSlug } from "./categories";
import { CampaignImage } from "./campaign-image";
import type { CampaignSlot, EditorialSlot } from "./campaign-media";
import { CollectionBanner } from "./collection-banner";
import { Breadcrumb } from "./breadcrumb";
import { CollectionBreadcrumb } from "./collection-products";
import { CollectionContent } from "./shop/collection-content";
import { ArrowIcon } from "./icons";

/** Photo and framing of each collection in the small "other collections" tiles. */
const tiles: Record<CollectionSlug, { slot: CampaignSlot | EditorialSlot; position: string }> = {
  women: { slot: "women", position: "object-[50%_0%]" },
  children: { slot: "hero-2", position: "object-[0%_20%]" },
  accessories: { slot: "accessories", position: "object-[50%_40%]" },
  underwear: { slot: "editorial-underwear", position: "object-center" },
};

export async function collectionMetadata(slug: CollectionSlug): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: collectionName(dict, slug), description: collectionBody(dict, slug) };
}

/**
 * A collection page. The hero is static; products are read from the catalog at request time inside
 * Suspense, with honest empty and unavailable states. No prices or availability are shown.
 */
export async function CollectionView({
  slug,
  searchParams,
}: {
  slug: CollectionSlug;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const others = collections.filter((c) => c.slug !== slug);

  return (
    <>
      <CollectionBanner slug={slug} dict={dict} />

      <div className="border-b border-espresso/10">
        <Container className="py-3">
          <Suspense
            fallback={<Breadcrumb label={dict.nav.breadcrumb} items={[{ label: dict.nav.home, href: `/${locale}` }, { label: collectionName(dict, slug) }]} />}
          >
            <CollectionBreadcrumb slug={slug} locale={locale} dict={dict} />
          </Suspense>
        </Container>
      </div>

      <section aria-label={dict.categoryPage.productsTitle}>
        <Suspense fallback={<div aria-hidden className="h-64" />}>
          <CollectionContent slug={slug} locale={locale} dict={dict} searchParams={searchParams} />
        </Suspense>
      </section>

      <nav aria-label={dict.categoryPage.others} className="border-t border-espresso/10 bg-sand">
        <Container className="py-10 sm:py-14">
          <p className="text-center font-display text-title text-espresso">{dict.categoryPage.others}</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-3 sm:gap-5">
            {others.map((c) => (
              <li key={c.slug}>
                <Link href={`/${locale}/${c.slug}`} className="art-frame block bg-ivory">
                  <div className="relative aspect-[3/2] overflow-hidden">
                    <div className="art-zoom absolute inset-0">
                      <CampaignImage slot={tiles[c.slug].slot} alt="" label={dict.campaign.placeholder} sizes="(min-width: 640px) 30vw, 92vw" imageClassName={tiles[c.slug].position} />
                    </div>
                  </div>
                  <span className="flex items-center justify-center gap-2 py-4 text-sm font-medium text-espresso">
                    {collectionName(dict, c.slug)}
                    <ArrowIcon />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </nav>
    </>
  );
}
