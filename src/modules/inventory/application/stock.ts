import { and, eq, inArray, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { pgErrorCode } from "@/shared/db/errors";
import { runInTransaction } from "@/shared/db/transaction";
import type { AuditTrail } from "@/shared/kernel/audit";
import type { RequestContext } from "@/shared/kernel/authorization";

import { INVENTORY_PERMISSIONS } from "../domain/permissions";
import { DEFAULT_LOCATION, STOCK_MAX, type StockIssue, type StockKind, type StockResult } from "../domain/stock";
import { stockLevels } from "../infrastructure/schema";

export interface InventoryOptions {
  readonly pool: Pool;
  /** Where stock changes are recorded, in the same transaction (ADR-037). */
  readonly audit?: AuditTrail;
}

const refused = (code: StockIssue["code"], path: string): StockResult<never> => ({ ok: false, issues: [{ code, path }] });

/**
 * Stock (ADR-019, ADR-042). Reads come from stock_levels; the only write is
 * inventory_set_on_hand(), which records a movement and updates the level in one transaction.
 */
export function createInventory({ pool, audit }: InventoryOptions) {
  return {
    /** Quantity on hand per variant at the main location; variants never counted are 0. */
    async onHand(ctx: RequestContext, variantIds: readonly string[]): Promise<Map<string, number>> {
      await ctx.authorize(INVENTORY_PERMISSIONS.stockRead);
      const ids = [...new Set(variantIds)];
      const levels = new Map(ids.map((id) => [id, 0]));
      if (ids.length === 0) return levels;
      const rows = await runInTransaction(pool, (tx) =>
        tx.db
          .select({ variantId: stockLevels.variantId, onHand: stockLevels.onHand })
          .from(stockLevels)
          .where(and(inArray(stockLevels.variantId, ids), eq(stockLevels.location, DEFAULT_LOCATION))),
      );
      for (const row of rows) levels.set(row.variantId, row.onHand);
      return levels;
    },

    /**
     * Sets the counted quantity of one variant. The difference is recorded as one movement of the
     * given kind. `requestId` makes a retried request (a double click, a resent form) change nothing.
     */
    async setOnHand(
      ctx: RequestContext,
      input: { variantId: string; quantity: number; requestId: string; kind?: StockKind; note?: string; /** The quantity the person saw; a newer count is never overwritten. */ expectedOnHand?: number },
    ): Promise<StockResult<{ onHand: number }>> {
      await ctx.authorize(INVENTORY_PERMISSIONS.stockManage);
      if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > STOCK_MAX) return refused("invalid_quantity", "quantity");
      if (!/^[A-Za-z0-9-]{8,100}$/.test(input.requestId)) return refused("invalid_request", "requestId");
      const expected = input.expectedOnHand ?? null;
      if (expected !== null && (!Number.isInteger(expected) || expected < 0 || expected > STOCK_MAX)) return refused("invalid_request", "expectedOnHand");
      const actor = ctx.actor.kind === "user" ? ctx.actor.userId : null;
      try {
        const rows = await runInTransaction(pool, async (tx) => {
          // Pieces held for orders that were never paid must not stop a count.
          await tx.db.execute(sql`SELECT inventory_release_expired(ARRAY[${input.variantId}::uuid])`);
          const set = await tx.db.execute<{ on_hand: number; movement_id: string }>(
            sql`SELECT on_hand, movement_id FROM inventory_set_on_hand(${input.variantId}::uuid, ${DEFAULT_LOCATION}, ${input.quantity}, ${input.kind ?? "stocktake"}, ${input.requestId}, ${actor}::uuid, ${(input.note ?? "").slice(0, 500)}, ${expected}::integer)`,
          );
          const movementId = set.rows[0]?.movement_id;
          if (audit && movementId) {
            // Only a movement made by this transaction: a repeated request gets the first one back.
            // (An EXCEPTION block in the database function would make a subtransaction and defeat this test.)
            const made = await tx.db.execute<{ delta_on_hand: number; on_hand_after: number }>(
              sql`SELECT delta_on_hand, on_hand_after FROM stock_movements WHERE id = ${movementId}::uuid AND xmin = pg_current_xact_id()::xid`,
            );
            const movement = made.rows[0];
            if (movement && Number(movement.delta_on_hand) !== 0) {
              const after = Number(movement.on_hand_after);
              await audit.record(tx, ctx, { type: "inventory.stock.set", subject: { type: "variant", id: input.variantId }, outcome: "success", metadata: { before: after - Number(movement.delta_on_hand), after } });
            }
          }
          return set;
        });
        const onHand = Number(rows.rows[0]?.on_hand ?? input.quantity);
        return { ok: true, value: { onHand } };
      } catch (error) {
        switch (pgErrorCode(error)) {
          case "23503":
            return refused("variant_not_found", "variantId");
          case "23514":
            return refused("below_reserved", "quantity");
          case "23505":
            return refused("duplicate_request", "requestId");
          case "22003":
            return refused("invalid_quantity", "quantity");
          case "FCS01":
            return refused("stock_changed", "quantity");
          default:
            throw error;
        }
      }
    },
  };
}

export type Inventory = ReturnType<typeof createInventory>;
