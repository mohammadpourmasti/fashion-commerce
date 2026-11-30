import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MAX_QUERY_LENGTH, searchDemoProducts } from "@/modules/commerce";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Button, Container, Heading } from "@/shared/ui";
import { collectionName, collections } from "../_components/categories";
import { catalogGrid } from "../_components/shop/catalog-grid";
import { CatalogTile } from "../_components/shop/catalog-tile";
import { demoStoreEnabled } from "../_components/shop/demo-enabled";
import { demoSummary } from "../_components/shop/demo-views";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).search.title, robots: { index: false } };
}

/** Search over the demo products (ADR-036). The form is a plain GET, so it also works without JavaScript. */
async function Content({ searchParams }: { searchParams: PageProps<"/[locale]/search">["searchParams"] }) {
  await connection();
  const [params, locale, dict] = await Promise.all([searchParams, getLocale(), getDictionary()]);
  if (!demoStoreEnabled()) notFound();
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (raw ?? "").slice(0, MAX_QUERY_LENGTH).trim();
  const results = searchDemoProducts(query);

  return (
    <>
      <Container className="py-8 sm:py-12">
        <Heading as="h1" level="title" className="text-center text-espresso">{dict.search.title}</Heading>
        <form role="search" action={`/${locale}/search`} className="mx-auto mt-6 flex max-w-xl gap-2">
          <input
            key={query}
            type="search"
            name="q"
            defaultValue={query}
            maxLength={MAX_QUERY_LENGTH}
            aria-label={dict.search.title}
            placeholder={dict.search.placeholder}
            className="min-h-12 min-w-0 flex-1 border border-espresso/25 bg-ivory px-4 text-base"
          />
          <Button type="submit">{dict.search.submit}</Button>
        </form>
        <p role="status" className="mt-4 text-center text-sm text-stone-ink">
          {query === ""
            ? dict.search.prompt
            : results.length === 0
              ? `${dict.search.empty} «${query}»`
              : `${new Intl.NumberFormat(localeMeta[locale].intl).format(results.length)} ${dict.shop.results}`}
        </p>
        {results.length === 0 ? (
          <ul className="mt-6 flex flex-wrap justify-center gap-2">
            {collections.map(({ slug }) => (
              <li key={slug}>
                <Link href={`/${locale}/${slug}`} className="inline-flex min-h-11 items-center border border-espresso/20 px-5 text-sm hover:border-espresso">
                  {collectionName(dict, slug)}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Container>
      {results.length ? (
        <>
          <p className="border-y border-espresso/10 bg-sand/60 px-4 py-2 text-center text-xs text-espresso">{dict.shop.demoNote}</p>
          <ul className={`${catalogGrid} pb-12`}>
            {results.map((p) => (
              <li key={p.id} className="min-w-0">
                <CatalogTile product={demoSummary(p)} locale={locale} copy={dict.shop} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

export default function SearchPage(props: PageProps<"/[locale]/search">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}
