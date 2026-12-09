import { and, eq, inArray } from "drizzle-orm";
import type { Pool } from "pg";

import { pgErrorCode } from "@/shared/db/errors";
import { runInTransaction } from "@/shared/db/transaction";
import type { RequestContext } from "@/shared/kernel/authorization";

import { COMMERCE_PERMISSIONS } from "../domain/permissions";
import { checkPrice, STORE_CURRENCY, type PriceResult, type VariantPrice } from "../domain/pricing";
import { variantPrices } from "../infrastructure/schema";

export interface PricingOptions {
  readonly pool: Pool;
  readonly now?: () => Date;
}

/** Variant prices in the store currency (ADR-042). Each change is an outbox event, so it can be audited. */
export function createPricing({ pool, now = () => new Date() }: PricingOptions) {
  return {
    /** The price of each variant that has one. */
    async pricesFor(ctx: RequestContext, variantIds: readonly string[]): Promise<Map<string, VariantPrice>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.pricesRead);
      const ids = [...new Set(variantIds)];
      if (ids.length === 0) return new Map();
      const rows = await runInTransaction(pool, (tx) =>
        tx.db
          .select({ variantId: variantPrices.variantId, amountMinor: variantPrices.amountMinor, compareAtMinor: variantPrices.compareAtMinor })
          .from(variantPrices)
          .where(and(inArray(variantPrices.variantId, ids), eq(variantPrices.currency, STORE_CURRENCY))),
      );
      return new Map(rows.map((r) => [r.variantId, { amountMinor: r.amountMinor, compareAtMinor: r.compareAtMinor }]));
    },

    /** Sets the price of one variant, and optionally the earlier price shown struck through. */
    async setPrice(ctx: RequestContext, input: { variantId: string; amountMinor: number | null | undefined; compareAtMinor: number | null | undefined }): Promise<PriceResult<VariantPrice>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.pricesManage);
      const checked = checkPrice(input.amountMinor, input.compareAtMinor);
      if (!checked.ok) return checked;
      const price = checked.value;
      try {
        await runInTransaction(pool, async (tx) => {
          const at = now();
          await tx.db
            .insert(variantPrices)
            .values({ variantId: input.variantId, currency: STORE_CURRENCY, amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor, updatedAt: at })
            .onConflictDoUpdate({
              target: [variantPrices.variantId, variantPrices.currency],
              set: { amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor, updatedAt: at },
            });
          await tx.events.add({
            type: "commerce.price.changed",
            aggregate: { type: "variant", id: input.variantId },
            payload: { variantId: input.variantId, currency: STORE_CURRENCY, amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor },
          });
        });
      } catch (error) {
        if (pgErrorCode(error) === "23503") return { ok: false, issues: [{ code: "variant_not_found", path: "variantId" }] };
        throw error;
      }
      return { ok: true, value: price };
    },
  };
}

export type Pricing = ReturnType<typeof createPricing>;
