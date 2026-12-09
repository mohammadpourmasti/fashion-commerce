import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCatalog } from "@/composition/catalog";
import { CATALOG_PERMISSIONS, PRODUCT_LIST_MAX, type CategoryView, type ProductSummary } from "@/modules/catalog";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { Field, PageHeader, Panel, Select, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { SampleProducts } from "../../_components/sample-products";
import { createProductAction } from "../../_lib/product-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

type SearchParams = PageProps<"/[locale]/admin/products">["searchParams"];

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("products");
  return { title: allowed ? dict.admin.sections.products : { absolute: dict.admin.title } };
}

type Named = { readonly translations?: readonly { locale: string; name: string }[]; readonly names?: readonly { locale: string; name: string }[] };
const nameOf = (item: Named, locale: Locale) => {
  const list = item.translations ?? item.names ?? [];
  return list.find((t) => t.locale === locale)?.name || list.find((t) => t.locale === "fa")?.name || "";
};

const STATUSES = ["draft", "active", "archived"] as const;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Active categories as choices, indented by depth. */
function categoryChoices(categories: readonly CategoryView[], locale: Locale, parentId: string | null = null, depth = 0): { value: string; label: string }[] {
  return categories
    .filter((c) => c.parentId === parentId && c.status === "active")
    .sort((a, b) => a.position - b.position)
    .flatMap((c) => [{ value: c.id, label: `${"— ".repeat(depth)}${nameOf(c, locale)}` }, ...categoryChoices(categories, locale, c.id, depth + 1)]);
}

async function Products({ searchParams }: { searchParams: SearchParams }) {
  const [locale, dict, access, params] = await Promise.all([getLocale(), getDictionary(), requireStaff(), searchParams]);
  const copy = dict.admin.products;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "products");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  const query = one(params.q).slice(0, 200);
  const statusParam = one(params.status);
  const status = STATUSES.find((s) => s === statusParam);

  let data: { products: ProductSummary[]; categories: CategoryView[]; brands: { value: string; label: string }[]; canCreate: boolean; canTaxonomy: boolean };
  try {
    const catalog = getCatalog();
    const [products, categories, brands, canCreate, canTaxonomy] = await Promise.all([
      catalog.products.list(access.context, { query, status }),
      catalog.categories.tree(access.context),
      catalog.brands.list(access.context),
      access.context.can(CATALOG_PERMISSIONS.productsManage),
      access.context.can(CATALOG_PERMISSIONS.taxonomyManage),
    ]);
    data = {
      products,
      categories,
      brands: brands.filter((b) => b.status === "active").map((b) => ({ value: b.id, label: nameOf(b, locale) })),
      canCreate,
      canTaxonomy,
    };
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="products">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const categoryName = new Map(data.categories.map((c) => [c.id, nameOf(c, locale)]));
  const choices = categoryChoices(data.categories, locale);
  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  const date = new Intl.DateTimeFormat(localeMeta[locale].intl, { dateStyle: "medium" });
  const filtered = query !== "" || status !== undefined;

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="products">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.products} intro={copy.intro} />
      {data.canCreate ? (
        <a href="#product-add" className="mt-6 inline-flex min-h-11 items-center rounded-control bg-wine px-5 text-sm font-medium text-ivory hover:bg-wine-deep">
          {copy.add}
        </a>
      ) : null}

      <Panel id="product-list" title={dict.admin.sections.products} className="mt-10">
        {/* A plain GET form: the search is part of the address, so it survives a reload and can be shared. */}
        <form className="flex flex-wrap items-end gap-3" role="search">
          <Field label={copy.search} name="q" defaultValue={query} className="min-w-48 flex-1" maxLength={200} />
          <Select
            label={copy.status}
            name="status"
            defaultValue={status ?? ""}
            options={[{ value: "", label: copy.allStatuses }, ...STATUSES.map((s) => ({ value: s, label: copy.statuses[s] }))]}
            className="w-40"
          />
          <button type="submit" className="h-11 rounded-control border border-espresso px-5 text-sm font-medium text-espresso hover:bg-espresso hover:text-ivory">
            {copy.searchSubmit}
          </button>
        </form>

        {data.products.length === 0 ? (
          <p className="mt-6 text-sm text-muted">{filtered ? copy.noMatch : copy.empty}</p>
        ) : (
          <ul className="mt-6 divide-y divide-champagne-soft">
            {data.products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/${locale}/admin/products/${p.id}`} prefetch={false} className="font-medium text-espresso underline-offset-4 hover:underline">
                    {nameOf(p, locale)}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted">
                    {[categoryName.get(p.primaryCategoryId), `${copy.variants}: ${number.format(p.activeVariants)}`, `${copy.images}: ${number.format(p.images)}`, `${copy.updated}: ${date.format(p.updatedAt)}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <StatusBadge className={p.status === "active" ? "border-wine text-wine" : undefined}>{copy.statuses[p.status]}</StatusBadge>
                <Link href={`/${locale}/admin/products/${p.id}`} prefetch={false} className="inline-flex min-h-11 items-center rounded-control border border-espresso px-4 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory">
                  {copy.edit}
                  <span className="sr-only"> {nameOf(p, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data.products.length >= PRODUCT_LIST_MAX ? <p className="mt-4 text-sm text-muted">{copy.tooMany.replace("{count}", number.format(PRODUCT_LIST_MAX))}</p> : null}
      </Panel>

      {data.canCreate ? (
        <Panel id="product-add" title={copy.add} intro={copy.addIntro} className="mt-6">
          {choices.length === 0 ? (
            // Only someone who may open the store's structure is pointed to it (ADR-037: no names of sections one cannot open).
            <p className="text-sm text-muted">{data.canTaxonomy ? copy.noCategories : copy.noCategoriesAsk}</p>
          ) : (
            <ActionForm action={createProductAction} locale={locale} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={copy.nameFa} name="nameFa" required dir="rtl" maxLength={200} />
                <Field label={copy.nameEn} name="nameEn" dir="ltr" maxLength={200} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label={copy.category} name="categoryId" options={choices} />
                <Select label={copy.brand} name="brandId" options={[{ value: "", label: copy.noBrand }, ...data.brands]} />
              </div>
              <FormButton label={copy.create} pendingLabel={dict.admin.changes.saving} />
            </ActionForm>
          )}
        </Panel>
      ) : null}

      <SampleProducts locale={locale} dict={dict} />
    </AdminFrame>
  );
}

export default function ProductsPage({ searchParams }: PageProps<"/[locale]/admin/products">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Products searchParams={searchParams} />
    </Suspense>
  );
}
