import { and, eq, inArray } from "drizzle-orm";
import type { Pool } from "pg";

import { pgErrorCode } from "@/shared/db/errors";
import { runInTransaction } from "@/shared/db/transaction";
import type { AuditTrail } from "@/shared/kernel/audit";
import type { RequestContext } from "@/shared/kernel/authorization";

import { COMMERCE_PERMISSIONS } from "../domain/permissions";
import { checkPrice, STORE_CURRENCY, type PriceResult, type VariantPrice } from "../domain/pricing";
import { variantPrices } from "../infrastructure/schema";

export interface PricingOptions {
  readonly pool: Pool;
  readonly now?: () => Date;
  /** Where price changes are recorded, in the same transaction (ADR-037). */
  readonly audit?: AuditTrail;
}

/** Variant prices in the store currency (ADR-042). Each change is an outbox event, so it can be audited. */
export function createPricing({ pool, now = () => new Date(), audit }: PricingOptions) {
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
          const row = { variantId: input.variantId, currency: STORE_CURRENCY, amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor, updatedAt: at };
          const key = and(eq(variantPrices.variantId, input.variantId), eq(variantPrices.currency, STORE_CURRENCY));
          // Insert first: a lock cannot be taken on a row that is not there, so of two first prices
          // made at once the second finds the first's row, locks it and knows what it replaces.
          const made = await tx.db.insert(variantPrices).values(row).onConflictDoNothing().returning({ id: variantPrices.variantId });
          let before: { amountMinor: number; compareAtMinor: number | null } | null = null;
          if (made.length === 0) {
            const [stored] = await tx.db.select({ amountMinor: variantPrices.amountMinor, compareAtMinor: variantPrices.compareAtMinor }).from(variantPrices).where(key).for("update");
            before = stored ?? null;
            await tx.db.update(variantPrices).set({ amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor, updatedAt: at }).where(key);
          }
          await tx.events.add({
            type: "commerce.price.changed",
            aggregate: { type: "variant", id: input.variantId },
            payload: { variantId: input.variantId, currency: STORE_CURRENCY, amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor },
          });
          if (before && before.amountMinor === price.amountMinor && before.compareAtMinor === price.compareAtMinor) return;
          await audit?.record(tx, ctx, {
            type: !before ? "commerce.price.set" : before.amountMinor === price.amountMinor ? "commerce.price.compare" : "commerce.price.change",
            subject: { type: "variant", id: input.variantId },
            outcome: "success",
            metadata: { amountMinor: price.amountMinor, compareAtMinor: price.compareAtMinor, previousAmountMinor: before?.amountMinor ?? null, previousCompareAtMinor: before?.compareAtMinor ?? null },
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
