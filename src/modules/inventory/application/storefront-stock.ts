import { and, eq, inArray, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";

import { DEFAULT_LOCATION } from "../domain/stock";
import { stockLevels } from "../infrastructure/schema";

/** From this many pieces down the shop says how many are left. */
export const LOW_STOCK_AT = 3;

/** What a shopper is told about one combination (ADR-045). */
export type Availability =
  | { readonly state: "in_stock" }
  | { readonly state: "low"; readonly left: number }
  | { readonly state: "out" };

/** The shop's wording of a quantity that may be sold: on hand minus what is reserved, never below zero. */
export function availabilityOf(onHand: number, reserved: number): Availability {
  const left = Math.max(0, onHand - reserved);
  if (left === 0) return { state: "out" };
  return left <= LOW_STOCK_AT ? { state: "low", left } : { state: "in_stock" };
}

export interface StorefrontStockOptions {
  readonly pool: Pool;
}

/**
 * What the shop may say about stock (ADR-045). Public, like the rest of the storefront, and it never
 * reveals a count above the low-stock line. A combination that was never counted is out of stock.
 */
export function createStorefrontStock({ pool }: StorefrontStockOptions) {
  return {
    async availability(variantIds: readonly string[]): Promise<Map<string, Availability>> {
      const ids = [...new Set(variantIds)];
      const result = new Map<string, Availability>(ids.map((id) => [id, { state: "out" }]));
      if (ids.length === 0) return result;
      const rows = await runInTransaction(pool, (tx) =>
        tx.db
          .select({ variantId: stockLevels.variantId, onHand: stockLevels.onHand, // A hold whose time has run out no longer counts, even before anything has released it.
            reserved: sql<number>`${stockLevels.reserved} - coalesce((SELECT sum(h.quantity) FROM stock_holds h WHERE h.variant_id = "stock_levels"."variant_id" AND h.location = "stock_levels"."location" AND h.state = 'held' AND h.expires_at < now()), 0)::integer`.mapWith(Number) })
          .from(stockLevels)
          .where(and(inArray(stockLevels.variantId, ids), eq(stockLevels.location, DEFAULT_LOCATION))),
      );
      for (const row of rows) result.set(row.variantId, availabilityOf(row.onHand, row.reserved));
      return result;
    },
  };
}

export type StorefrontStock = ReturnType<typeof createStorefrontStock>;
