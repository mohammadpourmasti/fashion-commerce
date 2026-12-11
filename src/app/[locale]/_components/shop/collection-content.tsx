import { connection } from "next/server";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Container } from "@/shared/ui";
import { CollectionProducts } from "../collection-products";
import type { CollectionSlug } from "../categories";
import { demoListing } from "./demo-views";
import { Listing } from "./listing";
import { shopShowsDemo } from "./shop-mode";

/** The real catalogue; sample products only in development and preview while nothing is published (ADR-036, ADR-045). */
export async function CollectionContent(props: {
  slug: CollectionSlug;
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  if (!(await shopShowsDemo())) {
    return (
      <Container className="py-12 sm:py-16">
        <CollectionProducts {...props} />
      </Container>
    );
  }
  const { products, options } = demoListing(props.slug);
  return <Listing key={props.slug} products={products} options={options} locale={props.locale} copy={props.dict.shop} />;
}
