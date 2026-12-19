import { sql } from "drizzle-orm";

import type { Tx } from "@/shared/db/transaction";

/**
 * Pieces kept aside for an order (ADR-048). Every function works in the caller's transaction, so the
 * hold and the change that needs it commit or roll back together. The database functions do the
 * locking; the application role cannot write stock or holds itself.
 */

export interface HoldItem {
  readonly variantId: string;
  readonly quantity: number;
}

const list = (values: readonly (string | number)[]) => `{${values.join(",")}}`;

/** Keeps all the pieces aside, or none: false when there are not enough. `minutes: null` never runs out. */
export async function holdStock(tx: Tx, reference: string, items: readonly HoldItem[], minutes: number | null): Promise<boolean> {
  const result = await tx.db.execute<{ held: boolean }>(
    sql`SELECT inventory_hold(${reference}::uuid, ${list(items.map((i) => i.variantId))}::uuid[], ${list(items.map((i) => i.quantity))}::integer[], ${minutes}::integer) AS held`,
  );
  return result.rows[0]?.held === true;
}

/** Takes the end time off a hold; false when the hold has already been released. */
export async function keepHold(tx: Tx, reference: string): Promise<boolean> {
  const result = await tx.db.execute<{ kept: boolean }>(sql`SELECT inventory_keep_hold(${reference}::uuid) AS kept`);
  return result.rows[0]?.kept === true;
}

export async function releaseHold(tx: Tx, reference: string): Promise<void> {
  await tx.db.execute(sql`SELECT inventory_release_hold(${reference}::uuid)`);
}

/** Takes held pieces out of the stock for good; false when nothing is held for the reference. */
export async function sellHold(tx: Tx, reference: string, actorUserId: string | null, note: string): Promise<boolean> {
  const result = await tx.db.execute<{ sold: boolean }>(sql`SELECT inventory_sell_hold(${reference}::uuid, ${actorUserId}::uuid, ${note}) AS sold`);
  return result.rows[0]?.sold === true;
}
