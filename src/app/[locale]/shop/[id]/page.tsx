import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { findDemoProduct, relatedDemoProducts } from "@/modules/commerce";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container, Heading } from "@/shared/ui";
import { Breadcrumb } from "../../_components/breadcrumb";
import { collectionName } from "../../_components/categories";
import { demoStoreEnabled } from "../../_components/shop/demo-enabled";
import { demoShopCatalog, demoSummary, demoView } from "../../_components/shop/demo-views";
import { ProductDetail } from "../../_components/shop/product-detail";
import { catalogGrid } from "../../_components/shop/catalog-grid";
import { CatalogTile } from "../../_components/shop/catalog-tile";

/** Sample pages are never indexed. */
export const metadata: Metadata = { robots: { index: false } };

/** Demo product page (ADR-036). Real catalogue products live at /products/[slug]. */
async function DemoProductContent({ params }: { params: PageProps<"/[locale]/shop/[id]">["params"] }) {
  await connection();
  const [{ id }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()]);
  const product = demoStoreEnabled() ? findDemoProduct(id) : undefined;
  if (!product) notFound();

  return (
    <>
      <Container className="py-6 sm:py-10">
        <Breadcrumb
          label={dict.nav.breadcrumb}
          className="mb-6"
          items={[
            { label: dict.nav.home, href: `/${locale}` },
            { label: collectionName(dict, product.collection), href: `/${locale}/${product.collection}` },
            { label: product.name[locale] },
          ]}
        />
        {/* Keyed so the choices reset when moving to another product. `catalog` is every sample product
            (adding to the bag rewrites it against the full list); a real catalogue should check on the
            server instead of sending every product to the page. */}
        <ProductDetail key={product.id} product={demoView(product)} catalog={demoShopCatalog()} locale={locale} copy={dict.shop} />
      </Container>
      <section aria-labelledby="similar-title" className="border-t border-espresso/10">
        <Heading id="similar-title" level="title" className="py-8 text-center sm:py-10">{dict.shop.similar}</Heading>
        <ul className={`${catalogGrid} pb-12`}>
          {relatedDemoProducts(product).map((p) => (
            <li key={p.id} className="min-w-0">
              <CatalogTile product={demoSummary(p)} locale={locale} copy={dict.shop} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function DemoProductPage(props: PageProps<"/[locale]/shop/[id]">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <DemoProductContent params={props.params} />
    </Suspense>
  );
}
