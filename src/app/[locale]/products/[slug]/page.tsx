import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import type { StorefrontProduct } from "@/modules/catalog";
import { localeMeta, locales, type Locale } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink, Container, Eyebrow, Heading } from "@/shared/ui";
import { Breadcrumb } from "../../_components/breadcrumb";
import { getCatalog } from "../../_components/catalog";
import { decodeSlug, productHref } from "../../_components/product-url";

type Loaded = { status: "ok"; product: StorefrontProduct } | { status: "missing" } | { status: "unavailable" };

/** Deduplicated per request: the page and `generateMetadata` share one catalog read. */
const load = cache(async (slug: string, locale: Locale): Promise<Loaded> => {
  try {
    const result = await getCatalog().storefront.getProduct({ locale, slug });
    return result.ok ? { status: "ok", product: result.value } : { status: "missing" };
  } catch (error) {
    // Missing DATABASE_URL, connection failure, timeout: never crash the page; log the message only.
    console.error("[storefront] catalog unavailable:", error instanceof Error ? error.message : "unknown error");
    return { status: "unavailable" };
  }
});

/**
 * Title and description come from the product itself (its SEO fields, else its name and
 * description); the site name is appended by the root layout's title template. A missing or
 * unavailable product gets no metadata at all: the page answers with the not-found or unavailable
 * UI, and Next.js adds `noindex` to not-found responses. The canonical URL is the product's slug in
 * the current locale; `languages` lists the slug of every locale that has one.
 */
export async function generateMetadata(props: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  await connection();
  const [{ slug: raw }, locale] = await Promise.all([props.params, getLocale()]);
  const loaded = await load(decodeSlug(raw), locale);
  if (loaded.status !== "ok") return {};

  const { product } = loaded;
  const title = product.seoTitle ?? product.name;
  const description = product.seoDescription ?? (product.description || undefined);
  const languages = Object.fromEntries(
    locales.flatMap((l) => (product.slugs[l] ? [[localeMeta[l].intl, productHref(l, product.slugs[l])] as const] : [])),
  );
  return {
    title,
    description,
    alternates: { canonical: productHref(locale, product.slug), languages },
    openGraph: { title, description, locale: localeMeta[locale].intl.replace("-", "_"), type: "website" },
  };
}

/**
 * Minimal real product route (the full product page is the next step): resolves the product,
 * redirects to the canonical slug of the current locale, and shows breadcrumb, brand, name and
 * description. No price, stock or images are invented.
 */
async function Product({ params }: { params: PageProps<"/[locale]/products/[slug]">["params"] }) {
  await connection();
  const [{ slug: raw }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()]);
  const slug = decodeSlug(raw);
  const loaded = await load(slug, locale);

  if (loaded.status === "missing") notFound();
  if (loaded.status === "unavailable") {
    return (
      <Container className="py-16">
        <Heading as="h1" level="headline" className="text-espresso">
          {dict.categoryPage.unavailableTitle}
        </Heading>
        <p className="mt-4 max-w-prose text-muted">{dict.categoryPage.unavailableBody}</p>
        <div className="mt-8">
          <ButtonLink href={`/${locale}`} variant="secondary">
            {dict.categoryPage.back}
          </ButtonLink>
        </div>
      </Container>
    );
  }

  const { product } = loaded;
  if (product.slug !== slug) redirect(productHref(locale, product.slug));

  return (
    <Container className="py-8 sm:py-12">
      <Breadcrumb
        label={dict.nav.breadcrumb}
        items={[
          { label: dict.nav.home, href: `/${locale}` },
          ...product.breadcrumb.map((c) => ({ label: c.name })),
          { label: product.name },
        ]}
      />
      <div className="mt-10 max-w-2xl">
        {product.brand ? <Eyebrow>{product.brand.name}</Eyebrow> : null}
        <Heading as="h1" level="headline" className="mt-3 text-espresso">
          {product.name}
        </Heading>
        {product.description ? <p className="mt-6 max-w-prose text-lead text-muted">{product.description}</p> : null}
      </div>
    </Container>
  );
}

export default function ProductPage(props: PageProps<"/[locale]/products/[slug]">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Product params={props.params} />
    </Suspense>
  );
}
