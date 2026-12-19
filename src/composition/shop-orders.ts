import { z } from "zod";

import { describeForLog, type StorefrontProduct } from "@/modules/catalog";
import { LINE_QUANTITY_MAX, ORDER_LINES_MAX, type CustomerInput, type OrderLineInput, type OrderResult } from "@/modules/commerce";
import { getPool } from "@/shared/db/client";
import { describeError } from "@/shared/db/describe-error";
import { runInTransaction } from "@/shared/db/transaction";
import type { Locale } from "@/shared/i18n/config";
import { thumbKeyOf } from "@/shared/storage/storage";

import { getCatalog } from "./catalog";
import { loadProductOffers, type ProductOffers } from "./shop-offers";
import { getOrders, getPaymentSettings } from "./store";

/**
 * Joins catalog, prices, stock and orders for the shop's bag and checkout (ADR-048). The browser only
 * says which combinations it wants and how many; names, prices and availability are read here.
 * Server-only.
 */

/** One line as the browser stores it. `slug` is the product's Persian web address, which every published product has. */
export const bagItemsSchema = z
  .array(z.object({ slug: z.string().min(1).max(300), variantId: z.uuid(), quantity: z.number().int().min(1).max(LINE_QUANTITY_MAX) }))
  .max(ORDER_LINES_MAX)
  .refine((items) => new Set(items.map((i) => i.variantId)).size === items.length);

export type BagItem = z.infer<typeof bagItemsSchema>[number];

export interface BagLine {
  readonly variantId: string;
  readonly quantity: number;
  /** "gone": no longer published or priced. "out": sold out. "short": fewer pieces left than asked for. */
  readonly problem: null | "gone" | "out" | "short";
  readonly left: number | null;
  readonly name: string;
  readonly options: string;
  readonly slug: string | null;
  readonly image: string | null;
  readonly unitMinor: number;
}

export interface BagQuote {
  readonly lines: readonly BagLine[];
  readonly subtotalMinor: number;
  readonly shippingMinor: number;
  readonly totalMinor: number;
}

/** Whether the shop takes orders right now. A database that cannot be read means it does not. */
export async function orderingTerms(): Promise<{ open: boolean; shippingMinor: number; verifyPhone: boolean }> {
  try {
    return await getPaymentSettings().shopTerms();
  } catch (error) {
    console.error("[storefront] ordering terms unavailable:", describeError(error));
    return { open: false, shippingMinor: 0, verifyPhone: false };
  }
}

interface Loaded {
  readonly fa: StorefrontProduct;
  readonly en: StorefrontProduct;
  readonly offers: ProductOffers;
}

async function load(slug: string): Promise<Loaded | null> {
  const catalog = getCatalog();
  const fa = await catalog.storefront.getProduct({ locale: "fa", slug });
  if (!fa.ok) return null;
  const en = fa.value.slugs.en ? await catalog.storefront.getProduct({ locale: "en", slug: fa.value.slugs.en }) : fa;
  return { fa: fa.value, en: en.ok ? en.value : fa.value, offers: await loadProductOffers(fa.value) };
}

function optionsOf(product: StorefrontProduct, valueIds: readonly string[], separator: string): string {
  const labels = new Map(product.axes.flatMap((axis) => axis.values.map((v) => [v.valueId, v.label] as const)));
  return valueIds.flatMap((id) => labels.get(id) ?? []).join(separator);
}

async function resolve(items: readonly BagItem[]) {
  const slugs = [...new Set(items.map((i) => i.slug))];
  const products = new Map(await Promise.all(slugs.map(async (slug) => [slug, await load(slug)] as const)));
  return items.map((item) => {
    const loaded = products.get(item.slug) ?? null;
    const variant = loaded?.fa.variants.find((v) => v.id === item.variantId);
    const quote = loaded?.offers.quotes[item.variantId];
    if (!loaded || !variant || !quote) return { item, found: null };
    return { item, found: { ...loaded, variant, unitMinor: quote.amountMinor, availability: loaded.offers.availability[item.variantId] ?? { state: "out" as const } } };
  });
}

export async function quoteBag(locale: Locale, items: readonly BagItem[]): Promise<BagQuote> {
  const [resolved, terms] = await Promise.all([resolve(items), orderingTerms()]);
  const lines = resolved.map(({ item, found }): BagLine => {
    if (!found) return { variantId: item.variantId, quantity: item.quantity, problem: "gone", left: null, name: "", options: "", slug: null, image: null, unitMinor: 0 };
    const product = locale === "fa" ? found.fa : found.en;
    const picture = found.fa.images[0];
    const { availability } = found;
    const problem = availability.state === "out" ? "out" : availability.state === "low" && availability.left < item.quantity ? "short" : null;
    return {
      variantId: item.variantId,
      quantity: item.quantity,
      problem,
      left: availability.state === "low" ? availability.left : null,
      name: product.name,
      options: optionsOf(product, found.variant.valueIds, locale === "fa" ? "، " : ", "),
      slug: product.slug,
      image: picture ? `/media/${thumbKeyOf(picture.storageKey)}` : null,
      unitMinor: found.unitMinor,
    };
  });
  const subtotalMinor = lines.reduce((sum, l) => sum + (l.problem === "gone" || l.problem === "out" ? 0 : l.unitMinor * l.quantity), 0);
  return { lines, subtotalMinor, shippingMinor: terms.shippingMinor, totalMinor: subtotalMinor + terms.shippingMinor };
}

export async function placeShopOrder(input: { token: string; customer: CustomerInput; items: readonly BagItem[]; expectedTotalMinor: number; verification: string | null }): Promise<OrderResult<{ number: number }>> {
  const resolved = await resolve(input.items);
  const lines: OrderLineInput[] = [];
  for (const { item, found } of resolved) {
    if (!found) return { ok: false, issues: [{ code: "item_unavailable", path: "" }] };
    const label = await runInTransaction(getPool(), (tx) => describeForLog(tx, { type: "variant", id: item.variantId }));
    lines.push({
      variantId: item.variantId,
      sku: label.sku ?? "",
      nameFa: found.fa.name,
      nameEn: found.en.name,
      optionsFa: optionsOf(found.fa, found.variant.valueIds, "، "),
      optionsEn: optionsOf(found.en, found.variant.valueIds, ", "),
      quantity: item.quantity,
      unitMinor: found.unitMinor,
    });
  }
  return getOrders().place({ token: input.token, customer: input.customer, lines, expectedTotalMinor: input.expectedTotalMinor, verification: input.verification });
}
