import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";

import { bestDiscount, type DiscountKind, type DiscountRule, type DiscountScope, type DiscountStatus } from "../domain/discounts";
import { STORE_CURRENCY } from "../domain/pricing";
import { discounts, variantPrices } from "../infrastructure/schema";

/** What a shopper pays for one combination (ADR-045). All amounts are integer rials. */
export interface PriceQuote {
  /** The price now: after the best running discount, if there is one. */
  readonly amountMinor: number;
  /** What the shopper would have paid without the discount, or the owner's own "earlier price"; null when nothing is crossed out. */
  readonly wasMinor: number | null;
  /** The running discount that made the price lower, by name; null when there is none. */
  readonly discountName: string | null;
}

/** One product whose combinations are to be priced. */
export interface PriceRequest {
  readonly productId: string;
  /** The product's categories and all their parents (`StorefrontProduct.categoryIds`). */
  readonly categoryIds: readonly string[];
  readonly variantIds: readonly string[];
}

export interface StorefrontPricesOptions {
  readonly pool: Pool;
  readonly now?: () => Date;
}

/** At most this many running discounts are read at once; the owner is unlikely to run more at the same moment. */
const RUNNING_DISCOUNT_MAX = 500;

/**
 * The prices the shop shows (ADR-045). Public, like the rest of the storefront: it needs no permission
 * and gives only what a shopper may see, never a code discount (a code is typed at checkout) and never
 * a paused or finished one. Discounts never stack (ADR-044).
 */
export function createStorefrontPrices({ pool, now = () => new Date() }: StorefrontPricesOptions) {
  return {
    /** The price of each combination that has one; a combination without a price is not for sale yet and is left out. */
    async quote(requests: readonly PriceRequest[]): Promise<Map<string, PriceQuote>> {
      const variantIds = [...new Set(requests.flatMap((r) => r.variantIds))];
      if (variantIds.length === 0) return new Map();
      const at = now();
      const { prices, running } = await runInTransaction(pool, async (tx) => ({
        prices: await tx.db
          .select({ variantId: variantPrices.variantId, amountMinor: variantPrices.amountMinor, compareAtMinor: variantPrices.compareAtMinor })
          .from(variantPrices)
          .where(and(inArray(variantPrices.variantId, variantIds), eq(variantPrices.currency, STORE_CURRENCY))),
        running: await tx.db
          .select()
          .from(discounts)
          .where(and(eq(discounts.status, "active"), isNull(discounts.code), or(isNull(discounts.startsAt), sql`${discounts.startsAt} <= ${at}`), or(isNull(discounts.endsAt), sql`${discounts.endsAt} > ${at}`)))
          .orderBy(desc(discounts.createdAt), desc(discounts.id))
          .limit(RUNNING_DISCOUNT_MAX),
      }));
      const rules = running.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        kind: r.kind as DiscountKind,
        value: r.value,
        scope: r.scope as DiscountScope,
        targetId: r.categoryId ?? r.productId,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        status: r.status as DiscountStatus,
      }));
      const priceOf = new Map(prices.map((p) => [p.variantId, p]));

      const quotes = new Map<string, PriceQuote>();
      for (const request of requests) {
        for (const variantId of request.variantIds) {
          const price = priceOf.get(variantId);
          if (!price) continue;
          const sale = bestDiscount<DiscountRule & { readonly id: string; readonly status: DiscountStatus }>(price.amountMinor, rules, { now: at, productId: request.productId, categoryIds: request.categoryIds });
          quotes.set(
            variantId,
            sale
              ? { amountMinor: sale.priceMinor, wasMinor: price.amountMinor, discountName: sale.discount.name }
              : { amountMinor: price.amountMinor, wasMinor: price.compareAtMinor !== null && price.compareAtMinor > price.amountMinor ? price.compareAtMinor : null, discountName: null },
          );
        }
      }
      return quotes;
    },
  };
}

export type StorefrontPrices = ReturnType<typeof createStorefrontPrices>;
