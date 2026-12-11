import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { findAxis, getCatalog } from "@/composition/catalog";
import { getDiscounts, getInventory, getPricing } from "@/composition/store";
import { CATALOG_PERMISSIONS, type AttributeValueView, type CategoryView } from "@/modules/catalog";
import { bestDiscount, COMMERCE_PERMISSIONS, type Discount, type VariantPrice } from "@/modules/commerce";
import { INVENTORY_PERMISSIONS } from "@/modules/inventory";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { RequestContext } from "@/shared/kernel/authorization";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../../_components/action-form";
import { AdminFrame } from "../../../_components/admin-frame";
import { AdminLoading } from "../../../_components/admin-loading";
import { AdminState } from "../../../_components/admin-state";
import { CheckboxGroup, Field, PageHeader, Panel, Select, StatusBadge, TextArea } from "../../../_components/admin-ui";
import { AdminUnavailable } from "../../../_components/admin-unavailable";
import { ProductImages } from "../../../_components/product-images";
import { productLifecycleAction, saveOptionsAction, saveVariantAction, updateProductAction } from "../../../_lib/product-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../../_lib/request";

type Params = PageProps<"/[locale]/admin/products/[id]">["params"];

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("products");
  return { title: allowed ? dict.admin.sections.products : { absolute: dict.admin.title } };
}

type Named = { readonly translations?: readonly { locale: string; name: string }[]; readonly labels?: readonly { locale: string; name: string }[] };
const nameIn = (item: Named, locale: string) => (item.translations ?? item.labels ?? []).find((t) => t.locale === locale)?.name ?? "";
const shown = (item: Named, locale: Locale) => nameIn(item, locale) || nameIn(item, "fa");

/** A product id is a UUID; anything else is not looked up at all. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function categoryChoices(categories: readonly CategoryView[], locale: Locale, keep: string, parentId: string | null = null, depth = 0): { value: string; label: string }[] {
  return categories
    .filter((c) => c.parentId === parentId && (c.status === "active" || c.id === keep))
    .sort((a, b) => a.position - b.position)
    .flatMap((c) => [{ value: c.id, label: `${"— ".repeat(depth)}${shown(c, locale)}` }, ...categoryChoices(categories, locale, keep, c.id, depth + 1)]);
}

/** Toman as typed in the panel: plain digits, no separators, so the field can be saved back as it is. */
const toman = (minor: number | null | undefined) => (minor ? String(Math.round(minor / 10)) : "");

/** Everything the editor shows, or null for a product that does not exist. Reads only what the person may see. */
async function loadEditor(ctx: RequestContext, id: string) {
  const catalog = getCatalog();
  const product = UUID.test(id) ? await catalog.products.get(ctx, { productId: id }) : null;
  if (!product?.ok) return null;
  const [variants, images, categories, brands, colors, sizes, canManage, canPublish, canPrice, canSeePrice, canStock, canSeeStock, canTaxonomy, canManageMedia, canSeeDiscounts] = await Promise.all([
    catalog.variants.list(ctx, { productId: id }),
    catalog.media.listImages(ctx, { productId: id }),
    catalog.categories.tree(ctx),
    catalog.brands.list(ctx),
    findAxis(catalog, ctx, "color"),
    findAxis(catalog, ctx, "size"),
    ctx.can(CATALOG_PERMISSIONS.productsManage),
    ctx.can(CATALOG_PERMISSIONS.productsPublish),
    ctx.can(COMMERCE_PERMISSIONS.pricesManage),
    ctx.can(COMMERCE_PERMISSIONS.pricesRead),
    ctx.can(INVENTORY_PERMISSIONS.stockManage),
    ctx.can(INVENTORY_PERMISSIONS.stockRead),
    ctx.can(CATALOG_PERMISSIONS.taxonomyManage),
    ctx.can(CATALOG_PERMISSIONS.mediaManage),
    ctx.can(COMMERCE_PERMISSIONS.discountsRead),
  ]);
  if (!variants.ok || !images.ok) throw new Error("variants of an existing product could not be read");
  const variantIds = variants.value.variants.map((v) => v.id);
  const [prices, stock, discounts] = await Promise.all([
    canSeePrice ? getPricing().pricesFor(ctx, variantIds) : Promise.resolve(new Map<string, VariantPrice>()),
    canSeeStock ? getInventory().onHand(ctx, variantIds) : Promise.resolve(new Map<string, number>()),
    canSeePrice && canSeeDiscounts ? getDiscounts().list(ctx) : Promise.resolve<Discount[]>([]),
  ]);
  // A discount on a category covers its subcategories, so a product counts as being in every parent too.
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
  const categoryIds = new Set<string>();
  for (const own of product.value.categoryIds) {
    for (let at: string | null | undefined = own; at && !categoryIds.has(at); at = parentOf.get(at)) categoryIds.add(at);
  }
  const imageCount = images.value.images.length;
  return { product: product.value, variants: variants.value, imageCount, images: images.value.images, canManageMedia, categories, brands, colors, sizes, canManage, canPublish, canPrice, canSeePrice, canStock, canSeeStock, canTaxonomy, prices, stock, discounts, categoryIds: [...categoryIds] };
}

async function Editor({ params }: { params: Params }) {
  const [{ id }, locale, dict, access] = await Promise.all([params, getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.products;
  const saving = dict.admin.changes.saving;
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
  const back = (
    <Link href={`/${locale}/admin/products`} prefetch={false} className="inline-flex min-h-11 items-center text-sm text-wine underline-offset-4 hover:underline">
      <span aria-hidden="true" className="me-2 rtl:-scale-x-100">←</span>
      {copy.back}
    </Link>
  );

  let data: Awaited<ReturnType<typeof loadEditor>>;
  try {
    data = await loadEditor(access.context, id);
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="products">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  if (!data) {
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="products">
        <AdminState title={copy.notFound.title} body={copy.notFound.body} action={back} />
      </AdminFrame>
    );
  }
  const { product, variants } = data;
  const archived = product.status === "archived";
  const editable = data.canManage && !archived;
  const name = shown(product, locale);
  const translation = (l: string) => product.translations.find((t) => t.locale === l);
  const valueLabel = new Map<string, string>([...(data.colors?.values ?? []), ...(data.sizes?.values ?? [])].map((v: AttributeValueView) => [v.id, shown(v, locale)]));
  const offered = new Set(variants.axes.flatMap((a) => a.valueIds));
  const axisIds = variants.axes.map((a) => a.attributeId);
  const locked = variants.variants.length > 0;

  /** The colours or sizes one may tick: active ones, plus any this product already offers. */
  const choices = (axis: typeof data.colors, kind: "color" | "size") =>
    (axis?.values ?? [])
      .filter((v) => v.status === "active" || offered.has(v.id))
      .sort((a, b) => a.position - b.position)
      .map((v) => ({ value: v.id, label: shown(v, locale), locked: offered.has(v.id), ...(kind === "color" ? { swatch: v.swatchHex } : {}) }));
  // Once a product has variants, only the kinds of choice it already has can grow.
  const showColors = !locked || (data.colors ? axisIds.includes(data.colors.id) : false);
  const showSizes = !locked || (data.sizes ? axisIds.includes(data.sizes.id) : false);
  const colorChoices = choices(data.colors, "color");
  const sizeChoices = choices(data.sizes, "size");

  const unpriced = data.canSeePrice ? variants.variants.filter((v) => v.status === "active" && !data.prices.has(v.id)).length : 0;
  const missing = [...(data.imageCount === 0 ? [copy.missingImage] : []), ...(unpriced > 0 ? [copy.missingPrice.replace("{count}", new Intl.NumberFormat(localeMeta[locale].intl).format(unpriced))] : [])];
  // Only what is on the screen counts: a one-version product shows no choices once it has its variant.
  const noChoices = !(showColors && colorChoices.length) && !(showSizes && sizeChoices.length) && locked;

  const lifecycle = (step: "publish" | "unpublish" | "archive" | "restore", label: string, variant: "wine" | "secondary", unavailable?: boolean) => (
    <ActionForm action={productLifecycleAction} locale={locale}>
      <input type="hidden" name="id" value={product.id} />
      <input type="hidden" name="version" value={product.version} />
      <input type="hidden" name="step" value={step} />
      <FormButton label={label} pendingLabel={saving} variant={variant} unavailable={unavailable} />
    </ActionForm>
  );

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="products">
      {back}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <PageHeader eyebrow={dict.admin.sections.products} title={name} />
      </div>
      <p className="mt-3">
        <StatusBadge className={product.status === "active" ? "border-wine text-wine" : undefined}>{copy.statuses[product.status]}</StatusBadge>
      </p>

      <div className="mt-8 space-y-6">
        <Panel id="details" title={copy.details} intro={copy.detailsIntro}>
          <ActionForm action={updateProductAction} locale={locale} className="space-y-3">
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="version" value={product.version} />
            <fieldset disabled={!editable} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={copy.nameFa} name="nameFa" defaultValue={translation("fa")?.name} required dir="rtl" maxLength={200} />
                <Field label={copy.nameEn} name="nameEn" defaultValue={translation("en")?.name} dir="ltr" maxLength={200} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextArea label={copy.descriptionFa} name="descriptionFa" defaultValue={translation("fa")?.description} dir="rtl" maxLength={10000} />
                <TextArea label={copy.descriptionEn} name="descriptionEn" defaultValue={translation("en")?.description} dir="ltr" maxLength={10000} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label={copy.category} name="categoryId" defaultValue={product.primaryCategoryId} options={categoryChoices(data.categories, locale, product.primaryCategoryId)} />
                <Select
                  label={copy.brand}
                  name="brandId"
                  defaultValue={product.brandId ?? ""}
                  options={[{ value: "", label: copy.noBrand }, ...data.brands.filter((b) => b.status === "active" || b.id === product.brandId).map((b) => ({ value: b.id, label: shown(b, locale) }))]}
                />
              </div>
            </fieldset>
            {editable ? <FormButton label={copy.save} pendingLabel={saving} /> : null}
          </ActionForm>
        </Panel>

        <Panel id="options" title={copy.options} intro={locked ? copy.optionsLocked : copy.optionsIntro}>
          <ActionForm action={saveOptionsAction} locale={locale} className="space-y-4">
            <input type="hidden" name="id" value={product.id} />
            <fieldset disabled={!editable} className="space-y-4">
              {showColors && colorChoices.length ? <CheckboxGroup legend={dict.admin.taxonomy.colors.title} name="color" options={colorChoices} /> : null}
              {showSizes && sizeChoices.length ? <CheckboxGroup legend={dict.admin.taxonomy.sizes.title} name="size" options={sizeChoices} /> : null}
              {!locked && (colorChoices.length === 0 || sizeChoices.length === 0) ? (
                <p className="text-sm text-muted">
                  {!data.canTaxonomy ? copy.noChoicesAsk : [colorChoices.length === 0 ? copy.noColors : null, sizeChoices.length === 0 ? copy.noSizes : null].filter(Boolean).join(" ")}
                </p>
              ) : null}
              {!locked ? (
                // Nothing ticked would make one version for good, so it is a choice of its own.
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="single" value="yes" className="size-4 accent-wine" />
                  {copy.single}
                </label>
              ) : null}
            </fieldset>
            {editable && !noChoices ? <FormButton label={copy.saveOptions} pendingLabel={saving} /> : null}
          </ActionForm>
        </Panel>

        <Panel id="stock" title={copy.stockTable} intro={copy.stockIntro}>
          {variants.variants.length === 0 ? (
            <p className="text-sm text-muted">{copy.noVariants}</p>
          ) : (
            <ul className="divide-y divide-champagne-soft">
              {variants.variants.map((v) => {
                const label = v.valueIds.length ? v.valueIds.map((id) => valueLabel.get(id) ?? "").join(" · ") : copy.oneVersion;
                const price = data.prices.get(v.id);
                const sale = price ? bestDiscount(price.amountMinor, data.discounts, { now: new Date(), productId: product.id, categoryIds: data.categoryIds }) : null;
                const onHand = String(data.stock.get(v.id) ?? 0);
                const discontinued = v.status === "discontinued";
                const canPrice = !archived && !discontinued && data.canPrice && data.canSeePrice;
                const canStock = !archived && !discontinued && data.canStock && data.canSeeStock;
                const legendId = `variant-${v.id}`;
                return (
                  <li key={v.id} className="py-4">
                    <ActionForm action={saveVariantAction} locale={locale}>
                      <input type="hidden" name="productId" value={product.id} />
                      <input type="hidden" name="variantId" value={v.id} />
                      {/* A new id each time the page is drawn: sending the same form twice counts the stock once. */}
                      <input type="hidden" name="requestId" value={randomUUID()} />
                      {/* What the page showed: only fields that differ are saved, and a newer stock count is never overwritten. */}
                      <input type="hidden" name="priceWas" value={toman(price?.amountMinor)} />
                      <input type="hidden" name="compareAtWas" value={toman(price?.compareAtMinor)} />
                      <input type="hidden" name="stockWas" value={onHand} />
                      {/* The fieldset is named by its combination, so each field is read out with it. */}
                      <fieldset aria-labelledby={legendId} className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-4">
                          <span id={legendId} className="font-medium">{label}</span>
                          <span className="text-xs text-muted">
                            {copy.sku}: <bdi dir="ltr">{v.sku}</bdi>
                          </span>
                          {discontinued ? <StatusBadge>{copy.discontinued}</StatusBadge> : null}
                          {data.canSeePrice && !price ? <StatusBadge>{copy.noPrice}</StatusBadge> : null}
                          {sale ? (
                            <span className="text-xs text-wine">
                              {copy.discounted.replace("{name}", sale.discount.name).replace("{price}", new Intl.NumberFormat(localeMeta[locale].intl).format(sale.priceMinor / 10))}
                            </span>
                          ) : null}
                        </div>
                        {data.canSeePrice ? (
                          <fieldset disabled={!canPrice} className="contents">
                            <Field label={copy.price} name="price" defaultValue={toman(price?.amountMinor)} dir="ltr" inputMode="numeric" maxLength={20} />
                            <Field label={copy.compareAt} name="compareAt" defaultValue={toman(price?.compareAtMinor)} dir="ltr" inputMode="numeric" maxLength={20} />
                          </fieldset>
                        ) : null}
                        {data.canSeeStock ? (
                          <fieldset disabled={!canStock} className="contents">
                            <Field label={copy.stock} name="stock" defaultValue={onHand} dir="ltr" inputMode="numeric" maxLength={8} />
                          </fieldset>
                        ) : null}
                        {canPrice || canStock ? <FormButton label={copy.saveRow} srLabel={label} pendingLabel={saving} variant="secondary" className="h-11 px-5" /> : null}
                      </fieldset>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel id="images" title={dict.admin.images.title}>
          <ProductImages
            productId={product.id}
            locale={locale}
            dict={dict}
            images={data.images}
            colors={(data.colors?.values ?? []).filter((v) => offered.has(v.id)).map((v) => ({ value: v.id, label: shown(v, locale) }))}
            editable={data.canManageMedia && !archived}
            keepOne={product.status === "active"}
          />
        </Panel>

        {data.canPublish ? (
          <Panel id="publishing" title={copy.publishing} intro={copy.publishingIntro}>
            {product.status === "draft" ? (
              missing.length ? (
                <div className="mb-4 text-sm">
                  <p className="font-medium">{copy.missing}</p>
                  <ul className="mt-1 list-disc ps-5 text-muted">
                    {missing.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mb-4 text-sm text-muted">{copy.ready}</p>
              )
            ) : null}
            <div className="flex flex-wrap items-start gap-3">
              {product.status === "draft" ? lifecycle("publish", copy.publish, "wine", data.imageCount === 0) : null}
              {product.status === "active" ? lifecycle("unpublish", copy.unpublish, "secondary") : null}
              {archived ? lifecycle("restore", copy.restore, "secondary") : lifecycle("archive", copy.archive, "secondary")}
            </div>
          </Panel>
        ) : null}
      </div>
    </AdminFrame>
  );
}

export default function ProductEditorPage({ params }: PageProps<"/[locale]/admin/products/[id]">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Editor params={params} />
    </Suspense>
  );
}
