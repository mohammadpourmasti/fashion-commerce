import { and, desc, eq } from "drizzle-orm";
import type { Pool } from "pg";

import { pgErrorCode } from "@/shared/db/errors";
import { runInTransaction, type Tx } from "@/shared/db/transaction";
import type { AuditTrail } from "@/shared/kernel/audit";
import type { RequestContext } from "@/shared/kernel/authorization";

import type { DiscountIssueCode, DiscountResult, DiscountRule, DiscountStatus } from "../domain/discounts";
import { checkDiscount } from "../domain/discounts";
import { COMMERCE_PERMISSIONS } from "../domain/permissions";
import { discounts } from "../infrastructure/schema";

export interface Discount extends DiscountRule {
  readonly id: string;
  readonly status: DiscountStatus;
  readonly version: number;
}

export type DiscountInput = Parameters<typeof checkDiscount>[0];

export const DISCOUNT_LIST_MAX = 200;

export interface DiscountsOptions {
  readonly pool: Pool;
  readonly now?: () => Date;
  /** Where discount changes are recorded, in the same transaction (ADR-037). */
  readonly audit?: AuditTrail;
}

const refused = (code: DiscountIssueCode, path: string): DiscountResult<never> => ({ ok: false, issues: [{ code, path }] });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const columns = (rule: DiscountRule) => ({
  name: rule.name,
  code: rule.code,
  kind: rule.kind,
  value: rule.value,
  scope: rule.scope,
  categoryId: rule.scope === "category" ? rule.targetId : null,
  productId: rule.scope === "product" ? rule.targetId : null,
  startsAt: rule.startsAt,
  endsAt: rule.endsAt,
});

/** Whether the stored discount already says everything in `next`; dates compare by their instant. */
function sameColumns(stored: Readonly<Record<string, unknown>>, next: ReturnType<typeof columns>): boolean {
  const plain = (value: unknown) => (value instanceof Date ? value.getTime() : (value ?? null));
  return Object.entries(next).every(([key, value]) => plain(stored[key]) === plain(value));
}

/** A database refusal as a problem the form can show; anything else is a real failure. */
function fromDatabase(error: unknown): DiscountResult<never> {
  const code = pgErrorCode(error);
  if (code === "23505") return refused("discount_code_taken", "code");
  if (code === "23503") return refused("discount_target", "target");
  throw error;
}

/** Discounts (ADR-044). Never deleted, only paused; every change is an outbox event. */
export function createDiscounts({ pool, now = () => new Date(), audit }: DiscountsOptions) {
  const changed = (id: string, rule: DiscountRule, status: DiscountStatus) => ({
    type: "commerce.discount.changed",
    aggregate: { type: "discount", id },
    payload: { discountId: id, status, kind: rule.kind, value: rule.value, scope: rule.scope, targetId: rule.targetId, hasCode: rule.code !== null },
  });

  const record = (tx: Tx, ctx: RequestContext, type: "create" | "update" | "pause" | "resume", id: string, rule: DiscountRule) =>
    audit?.record(tx, ctx, { type: `commerce.discount.${type}`, subject: { type: "discount", id }, outcome: "success", metadata: { name: rule.name, kind: rule.kind, value: rule.value } });

  return {
    /** The newest first. */
    async list(ctx: RequestContext): Promise<Discount[]> {
      await ctx.authorize(COMMERCE_PERMISSIONS.discountsRead);
      const rows = await runInTransaction(pool, (tx) => tx.db.select().from(discounts).orderBy(desc(discounts.createdAt), desc(discounts.id)).limit(DISCOUNT_LIST_MAX));
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        kind: r.kind as Discount["kind"],
        value: r.value,
        scope: r.scope as Discount["scope"],
        targetId: r.categoryId ?? r.productId,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        status: r.status as DiscountStatus,
        version: r.version,
      }));
    },

    async create(ctx: RequestContext, input: DiscountInput): Promise<DiscountResult<{ id: string }>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.discountsManage);
      const checked = checkDiscount(input);
      if (!checked.ok) return checked;
      if (checked.value.targetId !== null && !UUID.test(checked.value.targetId)) return refused("discount_target", "target");
      try {
        const id = await runInTransaction(pool, async (tx) => {
          const at = now();
          const [row] = await tx.db
            .insert(discounts)
            .values({ ...columns(checked.value), createdAt: at, updatedAt: at })
            .returning({ id: discounts.id });
          await tx.events.add(changed(row!.id, checked.value, "active"));
          await record(tx, ctx, "create", row!.id, checked.value);
          return row!.id;
        });
        return { ok: true, value: { id } };
      } catch (error) {
        return fromDatabase(error);
      }
    },

    /** Replaces a discount's rule, if it is still the version the person saw. */
    async update(ctx: RequestContext, input: DiscountInput & { id: string; version: number }): Promise<DiscountResult<{ version: number }>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.discountsManage);
      const checked = checkDiscount(input);
      if (!checked.ok) return checked;
      if (!UUID.test(input.id) || !Number.isInteger(input.version)) return refused("discount_not_found", "id");
      if (checked.value.targetId !== null && !UUID.test(checked.value.targetId)) return refused("discount_target", "target");
      try {
        return await runInTransaction(pool, async (tx): Promise<DiscountResult<{ version: number }>> => {
          // Read under a lock, so a save that changes nothing is not recorded as an edit.
          const [before] = await tx.db.select().from(discounts).where(eq(discounts.id, input.id)).for("update");
          const [row] = await tx.db
            .update(discounts)
            .set({ ...columns(checked.value), version: input.version + 1, updatedAt: now() })
            .where(and(eq(discounts.id, input.id), eq(discounts.version, input.version)))
            .returning({ status: discounts.status });
          if (!row) {
            const [exists] = await tx.db.select({ id: discounts.id }).from(discounts).where(eq(discounts.id, input.id));
            return exists ? refused("discount_changed", "version") : refused("discount_not_found", "id");
          }
          await tx.events.add(changed(input.id, checked.value, row.status as DiscountStatus));
          if (before && !sameColumns(before, columns(checked.value))) await record(tx, ctx, "update", input.id, checked.value);
          return { ok: true, value: { version: input.version + 1 } };
        });
      } catch (error) {
        return fromDatabase(error);
      }
    },

    /** Pauses or resumes. Doing it again changes nothing. */
    async setStatus(ctx: RequestContext, input: { id: string; status: DiscountStatus }): Promise<DiscountResult<null>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.discountsManage);
      if (!UUID.test(input.id)) return refused("discount_not_found", "id");
      return runInTransaction(pool, async (tx): Promise<DiscountResult<null>> => {
        const [row] = await tx.db.select().from(discounts).where(eq(discounts.id, input.id)).for("update");
        if (!row) return refused("discount_not_found", "id");
        if (row.status === input.status) return { ok: true, value: null };
        await tx.db.update(discounts).set({ status: input.status, version: row.version + 1, updatedAt: now() }).where(eq(discounts.id, input.id));
        await tx.events.add(
          changed(input.id, { ...row, kind: row.kind as Discount["kind"], scope: row.scope as Discount["scope"], targetId: row.categoryId ?? row.productId }, input.status),
        );
        await record(tx, ctx, input.status === "active" ? "resume" : "pause", input.id, { ...row, kind: row.kind as Discount["kind"], scope: row.scope as Discount["scope"], targetId: row.categoryId ?? row.productId });
        return { ok: true, value: null };
      });
    },
  };
}

export type Discounts = ReturnType<typeof createDiscounts>;
