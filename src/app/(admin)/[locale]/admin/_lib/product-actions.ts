"use server";

import { getCatalog, mergeProductTexts, saveOptions } from "@/composition/catalog";
import { getInventory, getPricing } from "@/composition/store";
import { checkPrice, parseToman } from "@/modules/commerce";
import { parseQuantity } from "@/modules/inventory";

import { localeOf, runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to products (ADR-042). Each action reads only its form and goes through runChange, which
 * checks the request and the session; the module services check permissions and validate. Every
 * export here is a public endpoint, so each one takes only a form.
 */

const texts = (form: FormData) => ({
  fa: { name: text(form, "nameFa"), description: text(form, "descriptionFa") },
  en: { name: text(form, "nameEn"), description: text(form, "descriptionEn") },
});
const version = (form: FormData) => Number.parseInt(text(form, "version"), 10) || 0;
const all = (form: FormData, name: string) => form.getAll(name).filter((v): v is string => typeof v === "string" && v !== "");

export async function createProductAction(form: FormData): Promise<ChangeState> {
  const locale = localeOf(form);
  return runChange(
    form,
    (ctx) =>
      getCatalog().products.create(ctx, {
        translations: mergeProductTexts(texts(form)),
        primaryCategoryId: text(form, "categoryId"),
        brandId: text(form, "brandId") || null,
      }),
    (dict) => dict.admin.products.created,
    (outcome) => `/${locale}/admin/products/${outcome.value.productId}`,
  );
}

export async function updateProductAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const catalog = getCatalog();
      const productId = text(form, "id");
      const stored = await catalog.products.get(ctx, { productId });
      if (!stored.ok) return stored;
      return catalog.products.update(ctx, {
        productId,
        expectedVersion: version(form),
        translations: mergeProductTexts(texts(form), stored.value.translations),
        primaryCategoryId: text(form, "categoryId"),
        brandId: text(form, "brandId") || null,
      });
    },
    (dict) => dict.admin.products.saved,
  );
}

export async function saveOptionsAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const colorIds = all(form, "color");
      const sizeIds = all(form, "size");
      const productId = text(form, "id");
      if (colorIds.length === 0 && sizeIds.length === 0 && text(form, "single") !== "yes") {
        // A product that already has its variants has nothing to change here.
        const current = await getCatalog().variants.list(ctx, { productId });
        if (current.ok && current.value.variants.length > 0) return { ok: true };
        // Otherwise nothing ticked would make one version for good (axes freeze), so it must be chosen on purpose.
        return { ok: false, issues: [{ code: "no_options_chosen", path: "options" }] };
      }
      return saveOptions(getCatalog(), ctx, { productId, colorIds, sizeIds });
    },
    (dict) => dict.admin.products.optionsSaved,
  );
}

/**
 * Saves one combination's price and stock, but only what was changed: each field is compared with
 * the value the page showed (`priceWas`, `compareAtWas`, `stockWas`). The stock count is set only if
 * the stock is still what the person saw, so a stale page never overwrites a newer count. Everything
 * typed is checked before anything is written. `requestId` (made when the page was drawn) makes a
 * double submit count the stock once.
 */
export async function saveVariantAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const productId = text(form, "productId");
      const variantId = text(form, "variantId");
      // The form names its product; the server checks that the combination belongs to it and may change.
      const catalog = getCatalog();
      const [product, variants] = await Promise.all([catalog.products.get(ctx, { productId }), catalog.variants.list(ctx, { productId })]);
      if (!product.ok || !variants.ok) return { ok: false, issues: [{ code: "variant_not_found", path: "variantId" }] };
      const variant = variants.value.variants.find((v) => v.id === variantId);
      if (!variant) return { ok: false, issues: [{ code: "variant_not_found", path: "variantId" }] };
      if (product.value.status === "archived") return { ok: false, issues: [{ code: "product_archived", path: "productId" }] };
      if (variant.status !== "active") return { ok: false, issues: [{ code: "variant_discontinued", path: "variantId" }] };

      const price = { now: parseToman(text(form, "price")), was: parseToman(text(form, "priceWas")) };
      const compareAt = { now: parseToman(text(form, "compareAt")), was: parseToman(text(form, "compareAtWas")) };
      const stockText = text(form, "stock");
      const stock = { now: stockText === "" ? null : parseQuantity(stockText), was: parseQuantity(text(form, "stockWas")) };
      const priceChanged = form.has("price") && (price.now !== price.was || compareAt.now !== compareAt.was);
      // A cleared stock field is a mistake, not "no change": it is refused rather than ignored.
      if (form.has("stock") && stockText === "") return { ok: false, issues: [{ code: "invalid_quantity", path: "stock" }] };
      const stockChanged = form.has("stock") && stock.now !== stock.was;

      // Check everything typed before writing anything.
      if (priceChanged) {
        const checked = checkPrice(price.now, compareAt.now);
        if (!checked.ok) return checked;
      }
      if (stockChanged && stock.now === null) return { ok: false, issues: [{ code: "invalid_quantity", path: "stock" }] };

      if (priceChanged) {
        const priced = await getPricing().setPrice(ctx, { variantId, amountMinor: price.now, compareAtMinor: compareAt.now });
        if (!priced.ok) return priced;
      }
      if (stockChanged && stock.now !== null) {
        const counted = await getInventory().setOnHand(ctx, { variantId, quantity: stock.now, requestId: text(form, "requestId"), expectedOnHand: stock.was ?? undefined });
        // The price may already be saved; say that the stock was not.
        if (!counted.ok) return priceChanged ? { ok: false, issues: [{ code: "price_saved_stock_not" }, ...counted.issues] } : counted;
      }
      return { ok: true };
    },
    (dict) => dict.admin.products.rowSaved,
  );
}

const LIFECYCLE = {
  publish: "published",
  unpublish: "unpublished",
  archive: "archivedDone",
  restore: "restoredDone",
} as const;
type Lifecycle = keyof typeof LIFECYCLE;

/** Publish, back to draft, archive or restore. The form names the step and the version it saw. */
export async function productLifecycleAction(form: FormData): Promise<ChangeState> {
  const step = text(form, "step");
  const chosen: Lifecycle | null = step === "publish" || step === "unpublish" || step === "archive" || step === "restore" ? step : null;
  return runChange(
    form,
    async (ctx) => {
      if (!chosen) return { ok: false, issues: [{ code: "invalid_transition", path: "step" }] };
      const catalog = getCatalog();
      const input = { productId: text(form, "id"), expectedVersion: version(form) };
      switch (chosen) {
        case "publish":
          return catalog.publication.publish(ctx, input);
        case "unpublish":
          return catalog.publication.unpublish(ctx, input);
        case "archive":
          return catalog.products.archive(ctx, input);
        case "restore":
          return catalog.products.restore(ctx, input);
      }
    },
    (dict) => dict.admin.products[LIFECYCLE[chosen ?? "publish"]],
  );
}
