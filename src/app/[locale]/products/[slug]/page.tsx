import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { loadProductOffers, type ProductOffers } from "@/composition/shop-offers";
import { orderingTerms } from "@/composition/shop-orders";
import type { StorefrontAttribute, StorefrontProduct } from "@/modules/catalog";
import { localeMeta, locales, type Locale } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { thumbKeyOf } from "@/shared/storage/storage";
import { ButtonLink, Container, Eyebrow, Heading } from "@/shared/ui";
import { Breadcrumb } from "../../_components/breadcrumb";
import { getCatalog } from "../../_components/catalog";
import { ProductChoices } from "../../_components/product-choices";
import { decodeSlug, productHref } from "../../_components/product-url";

type Loaded = { status: "ok"; product: StorefrontProduct; offers: ProductOffers } | { status: "missing" } | { status: "unavailable" };

/** Deduplicated per request: the page and `generateMetadata` share one catalog read. */
const load = cache(async (slug: string, locale: Locale): Promise<Loaded> => {
  try {
    const result = await getCatalog().storefront.getProduct({ locale, slug });
    if (!result.ok) return { status: "missing" };
    return { status: "ok", product: result.value, offers: await loadProductOffers(result.value) };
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

/** One descriptive attribute as a line of text, in the shopper's language. */
function attributeText(attribute: StorefrontAttribute, yes: string, no: string): string {
  switch (attribute.type) {
    case "select":
      return attribute.values.join(", ");
    case "number":
      return attribute.unit ? `${attribute.number} ${attribute.unit}` : attribute.number;
    case "boolean":
      return attribute.boolean ? yes : no;
    case "text":
      return attribute.text;
  }
}

/**
 * The real product page (ADR-045): resolves the product, redirects to the canonical slug of the
 * current locale, and shows breadcrumb, pictures, brand, name, the price and stock of each
 * colour and size, description and details. Nothing is invented: a combination without a price
 * says so, and there is no way to order yet.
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

  const { product, offers } = loaded;
  if (product.slug !== slug) redirect(productHref(locale, product.slug));
  const copy = dict.productPage;
  const { open } = await orderingTerms();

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
      <div className="mt-8">
        <ProductChoices
          axes={product.axes.map((a) => ({ id: a.attributeId, kind: a.kind, name: a.name, values: a.values.map((v) => ({ id: v.valueId, label: v.label, swatchHex: v.swatchHex })) }))}
          variants={product.variants.map((v) => ({ id: v.id, valueIds: v.valueIds }))}
          prices={offers.quotes}
          stock={offers.availability}
          pictures={product.images.map((i) => ({ id: i.id, src: `/media/${i.storageKey}`, thumb: `/media/${thumbKeyOf(i.storageKey)}`, alt: i.alt ?? product.name, colorValueId: i.colorValueId, width: i.width, height: i.height }))}
          locale={locale}
          copy={copy}
          order={open ? { slug: product.slugs.fa ?? product.slug, copy: dict.order } : null}
          header={
            <>
              {product.brand ? <Eyebrow>{product.brand.name}</Eyebrow> : null}
              <Heading as="h1" level="headline" className="mt-3 text-espresso">
                {product.name}
              </Heading>
            </>
          }
          details={
            <>
              {product.description ? <p className="max-w-prose leading-relaxed text-muted">{product.description}</p> : null}
              {product.attributes.length ? (
                <>
                  <h2 className="mt-6 text-sm font-medium text-espresso">{copy.details}</h2>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
                    {product.attributes.map((a) => (
                      <div key={a.attributeId} className="contents">
                        <dt className="text-stone-ink">{a.name}</dt>
                        <dd>{attributeText(a, copy.yes, copy.no)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
            </>
          }
        />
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
