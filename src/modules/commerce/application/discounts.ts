import { and, desc, eq } from "drizzle-orm";
import type { Pool } from "pg";

import { pgErrorCode } from "@/shared/db/errors";
import { runInTransaction } from "@/shared/db/transaction";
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

/** A database refusal as a problem the form can show; anything else is a real failure. */
function fromDatabase(error: unknown): DiscountResult<never> {
  const code = pgErrorCode(error);
  if (code === "23505") return refused("discount_code_taken", "code");
  if (code === "23503") return refused("discount_target", "target");
  throw error;
}

/** Discounts (ADR-044). Never deleted, only paused; every change is an outbox event. */
export function createDiscounts({ pool, now = () => new Date() }: DiscountsOptions) {
  const changed = (id: string, rule: DiscountRule, status: DiscountStatus) => ({
    type: "commerce.discount.changed",
    aggregate: { type: "discount", id },
    payload: { discountId: id, status, kind: rule.kind, value: rule.value, scope: rule.scope, targetId: rule.targetId, hasCode: rule.code !== null },
  });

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
        return { ok: true, value: null };
      });
    },
  };
}

export type Discounts = ReturnType<typeof createDiscounts>;
