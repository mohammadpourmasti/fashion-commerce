import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import type { ProductPage, StorefrontCategory } from "@/modules/catalog";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ButtonLink, Heading } from "@/shared/ui";
import { Breadcrumb } from "./breadcrumb";
import { getCatalog } from "./catalog";
import { loadCardOffers, type CardOffer } from "@/composition/shop-offers";
import { shopShowsDemo } from "./shop/shop-mode";
import { Pagination } from "./pagination";
import { ProductCard } from "./product-card";
import { HangerIcon } from "./icons";
import { collectionCategoryKey, collectionName, type CollectionSlug } from "./categories";

const PAGE_SIZE = 24;

type CategoryOutcome =
  | { status: "ok"; id: string; path: readonly StorefrontCategory[] }
  | { status: "missing" }
  | { status: "unavailable" };

type PageOutcome =
  | { status: "ok"; page: ProductPage; totalPages: number; offers: ReadonlyMap<string, CardOffer> }
  | { status: "empty" }
  | { status: "out-of-range" }
  | { status: "unavailable" };

/** Root-to-node path to the category with this key, or null when it is not visible. */
function pathTo(tree: readonly StorefrontCategory[], key: string): StorefrontCategory[] | null {
  for (const node of tree) {
    if (node.key === key) return [node];
    const nested = pathTo(node.children, key);
    if (nested) return [node, ...nested];
  }
  return null;
}

function failed(error: unknown): { status: "unavailable" } {
  // Missing DATABASE_URL, connection failure, timeout: never crash the page; log the message only.
  console.error("[storefront] catalog unavailable:", error instanceof Error ? error.message : "unknown error");
  return { status: "unavailable" };
}

/** Deduplicated per request, so the breadcrumb and the product grid share one category read. */
const loadCategory = cache(async (slug: CollectionSlug, locale: Locale): Promise<CategoryOutcome> => {
  try {
    const tree = await getCatalog().storefront.categoryTree({ locale });
    if (!tree.ok) return { status: "unavailable" };
    // Missing or inactive categories are simply absent from the visible tree.
    const path = pathTo(tree.value, collectionCategoryKey(slug));
    const category = path?.at(-1);
    return path && category ? { status: "ok", id: category.id, path } : { status: "missing" };
  } catch (error) {
    return failed(error);
  }
});

async function loadPage(slug: CollectionSlug, locale: Locale, page: number): Promise<PageOutcome> {
  const category = await loadCategory(slug, locale);
  if (category.status === "unavailable") return { status: "unavailable" };
  if (category.status === "missing") return { status: "empty" };
  try {
    const result = await getCatalog().storefront.listProducts({ locale, categoryId: category.id, page, pageSize: PAGE_SIZE });
    if (!result.ok) return { status: "unavailable" };
    const { items, total, pageSize } = result.value;
    if (total === 0) return { status: "empty" };
    if (items.length === 0) return { status: "out-of-range" };
    return { status: "ok", page: result.value, totalPages: Math.max(1, Math.ceil(total / pageSize)), offers: await loadCardOffers(items) };
  } catch (error) {
    return failed(error);
  }
}

/** `?page=` as a positive integer; anything else is page 1. */
function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = raw !== undefined && /^\d{1,6}$/.test(raw) ? Number(raw) : 1;
  return n >= 1 ? n : 1;
}

function Notice({ title, body, locale, dict }: { title: string; body: string; locale: Locale; dict: Dictionary }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
      <HangerIcon width="40" height="40" className="text-champagne" />
      <h2 className="mt-4 font-display text-title text-espresso">{title}</h2>
      <p className="mt-3 max-w-prose text-muted">{body}</p>
      <div className="mt-8">
        <ButtonLink href={`/${locale}`} variant="secondary">
          {dict.categoryPage.back}
        </ButtonLink>
      </div>
    </div>
  );
}

/** Reads the catalog at request time (never during prerender) and renders one page of the collection's products, with their prices and stock. */
export async function CollectionProducts({
  slug,
  locale,
  dict,
  searchParams,
}: {
  slug: CollectionSlug;
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const requested = parsePage((await searchParams).page);
  const outcome = await loadPage(slug, locale, requested);
  const basePath = `/${locale}/${slug}`;

  if (outcome.status === "out-of-range") redirect(basePath);
  if (outcome.status === "unavailable") {
    return <Notice title={dict.categoryPage.unavailableTitle} body={dict.categoryPage.unavailableBody} locale={locale} dict={dict} />;
  }
  if (outcome.status === "empty") {
    return <Notice title={dict.categoryPage.emptyTitle} body={dict.categoryPage.emptyBody} locale={locale} dict={dict} />;
  }
  return (
    <>
      <Heading as="h2" className="text-center text-espresso">
        {dict.categoryPage.productsTitle}
      </Heading>
      <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
        {outcome.page.items.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} offer={outcome.offers.get(p.id)} locale={locale} dict={dict} />
          </li>
        ))}
      </ul>
      <Pagination basePath={basePath} page={outcome.page.page} totalPages={outcome.totalPages} locale={locale} dict={dict} />
    </>
  );
}

/**
 * Breadcrumb from catalog data: home, any visible ancestors (plain text: only the four
 * collections have pages), then the collection. Falls back to the static collection name when the
 * catalog has nothing to say. Shares the request's single catalog read with the grid.
 */
export async function CollectionBreadcrumb({ slug, locale, dict }: { slug: CollectionSlug; locale: Locale; dict: Dictionary }) {
  await connection();
  // The sample shop (ADR-036) has no database, so it uses the static collection name.
  const category = (await shopShowsDemo()) ? null : await loadCategory(slug, locale);
  const path = category?.status === "ok" ? category.path : [];
  const items = path.length ? path.map((node) => ({ label: node.name })) : [{ label: collectionName(dict, slug) }];
  return <Breadcrumb label={dict.nav.breadcrumb} items={[{ label: dict.nav.home, href: `/${locale}` }, ...items]} />;
}
