import { createHash } from "node:crypto";

import { and, asc, count, desc, eq, gt, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { Pool } from "pg";

import { holdStock, keepHold, releaseHold, sellHold } from "@/modules/inventory";
import { runInTransaction, type Tx } from "@/shared/db/transaction";
import type { AuditTrail } from "@/shared/kernel/audit";
import type { RequestContext } from "@/shared/kernel/authorization";

import {
  checkCustomer,
  HOLD_MINUTES,
  LINE_QUANTITY_MAX,
  normalizeReference,
  OPEN_ORDERS_PER_PHONE,
  ORDER_LINES_MAX,
  orderRefused,
  orderState,
  type CustomerInput,
  type OrderResult,
  type OrderState,
  type OrderStatus,
} from "../domain/orders";
import { COMMERCE_PERMISSIONS } from "../domain/permissions";
import { orderLines, orders, paymentSettings } from "../infrastructure/schema";
import { consumeTicket } from "./phone-verification";

/** One line to order, as the server priced and named it. */
export interface OrderLineInput {
  readonly variantId: string;
  readonly sku: string;
  readonly nameFa: string;
  readonly nameEn: string;
  readonly optionsFa: string;
  readonly optionsEn: string;
  readonly quantity: number;
  readonly unitMinor: number;
}

export interface PlaceOrderInput {
  /**
   * 43 random URL-safe characters made by the browser. It becomes the order's secret link, and a
   * repeated request with the same token is the same order.
   */
  readonly token: string;
  readonly customer: CustomerInput;
  readonly lines: readonly OrderLineInput[];
  /** The total the shopper was shown; if it is different now, the order is not placed. */
  readonly expectedTotalMinor: number;
  /** The ticket from confirming the mobile number with an SMS code; needed only when the owner asks for it (ADR-049). */
  readonly verification?: string | null;
}

export interface OrderLine {
  readonly sku: string;
  readonly nameFa: string;
  readonly nameEn: string;
  readonly optionsFa: string;
  readonly optionsEn: string;
  readonly quantity: number;
  readonly unitMinor: number;
}

interface OrderBase {
  readonly number: number;
  readonly state: OrderState;
  readonly subtotalMinor: number;
  readonly shippingMinor: number;
  readonly totalMinor: number;
  readonly paymentReference: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly lines: readonly OrderLine[];
}

/** What the holder of an order's secret link sees. */
export interface ShopperOrder extends OrderBase {
  /** Where to pay; only while the order is waiting for payment. */
  readonly payTo: { readonly cardNumber: string; readonly holderName: string; readonly bankName: string } | null;
  /** How to reach the shop about this order; empty if the shop has not said. */
  readonly contact: string;
}

/** What staff see of one order. */
export interface StaffOrder extends OrderBase {
  readonly id: string;
  readonly version: number;
  readonly customer: CustomerInput;
}

export interface OrderSummary {
  readonly id: string;
  readonly number: number;
  readonly state: OrderState;
  readonly customerName: string;
  readonly totalMinor: number;
  readonly createdAt: Date;
}

/** One line of a signed-in customer's list of orders. */
export interface MyOrderSummary {
  readonly number: number;
  readonly state: OrderState;
  readonly totalMinor: number;
  readonly createdAt: Date;
}

export const ORDER_LIST_MAX = 200;

export interface OrdersOptions {
  readonly pool: Pool;
  readonly audit?: AuditTrail;
  readonly now?: () => Date;
  /** Told when a shopper reports a payment, after it is saved. A failure here never undoes the report. */
  readonly onPaymentReported?: (order: { number: number; totalMinor: number }) => Promise<void>;
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Thrown inside a transaction so everything it did is rolled back, and turned into an issue outside. */
class NotEnoughStock extends Error {}

type Row = typeof orders.$inferSelect;

/** One order at a time per mobile number, so the limit on unresolved orders cannot be raced past. */
const lockPhone = (tx: Tx, phone: string) => tx.db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`order:${phone}`}, 0))`);

/**
 * Orders of this mobile number that keep, or may keep, pieces aside: not yet paid and in time, or
 * reported as paid and waiting for staff. A reported payment proves nothing, so it counts too.
 */
async function unresolvedOf(tx: Tx, phone: string, at: Date, except?: string): Promise<number> {
  const [found] = await tx.db
    .select({ n: count() })
    .from(orders)
    .where(and(eq(orders.phone, phone), except ? ne(orders.id, except) : undefined, or(eq(orders.status, "payment_review"), and(eq(orders.status, "awaiting_payment"), gt(orders.expiresAt, at)))));
  return found?.n ?? 0;
}

async function linesOf(tx: Tx, orderId: string) {
  return tx.db.select().from(orderLines).where(eq(orderLines.orderId, orderId)).orderBy(asc(orderLines.line));
}

function base(row: Row, lines: Awaited<ReturnType<typeof linesOf>>, now: Date): OrderBase {
  return {
    number: row.number,
    state: orderState(row.status as OrderStatus, row.expiresAt, now),
    subtotalMinor: row.subtotalMinor,
    shippingMinor: row.shippingMinor,
    totalMinor: row.totalMinor,
    paymentReference: row.paymentReference,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    lines: lines.map(({ sku, nameFa, nameEn, optionsFa, optionsEn, quantity, unitMinor }) => ({ sku, nameFa, nameEn, optionsFa, optionsEn, quantity, unitMinor })),
  };
}

/** Card-to-card orders (ADR-048): a shopper places one and reports the transfer; staff confirm or cancel it. */
export function createOrders({ pool, audit, now = () => new Date(), onPaymentReported }: OrdersOptions) {
  const move = async (
    ctx: RequestContext,
    input: { id: string; version: number },
    from: readonly OrderStatus[],
    to: OrderStatus,
    event: "confirm" | "cancel" | "ship",
    stock: (tx: Tx, row: Row, items: { variantId: string; quantity: number }[]) => Promise<void>,
  ): Promise<OrderResult<{ version: number }>> => {
    await ctx.authorize(COMMERCE_PERMISSIONS.ordersManage);
    if (!UUID.test(input.id)) return orderRefused("order_not_found");
    try {
      return await runInTransaction(pool, async (tx): Promise<OrderResult<{ version: number }>> => {
        const [row] = await tx.db.select().from(orders).where(eq(orders.id, input.id)).for("update");
        if (!row) return orderRefused("order_not_found");
        if (row.version !== input.version || !from.includes(row.status as OrderStatus)) return orderRefused("order_changed");
        const lines = await linesOf(tx, row.id);
        await stock(tx, row, lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })));
        const version = row.version + 1;
        await tx.db.update(orders).set({ status: to, version, updatedAt: now() }).where(eq(orders.id, row.id));
        await audit?.record(tx, ctx, { type: `commerce.order.${event}`, subject: { type: "order", id: row.id }, outcome: "success", metadata: { number: row.number } });
        return { ok: true, value: { version } };
      });
    } catch (error) {
      if (error instanceof NotEnoughStock) return orderRefused("not_enough_stock");
      throw error;
    }
  };

  const viewWhere = (where: SQL | undefined): Promise<ShopperOrder | null> =>
    runInTransaction(pool, async (tx) => {
      const [row] = await tx.db.select().from(orders).where(where);
      if (!row) return null;
      const order = base(row, await linesOf(tx, row.id), now());
      const [settings] = await tx.db.select().from(paymentSettings).limit(1);
      const contact = settings?.contact ?? "";
      if (order.state !== "awaiting_payment") return { ...order, contact, payTo: null };
      return { ...order, contact, payTo: settings ? { cardNumber: settings.cardNumber, holderName: settings.holderName, bankName: settings.bankName } : null };
    });

  const reportWhere = async (where: SQL | undefined, typed: string): Promise<OrderResult<null>> => {
    const reference = normalizeReference(typed);
    if (!reference) return orderRefused("invalid_reference", "reference");
    const reported: { number: number; totalMinor: number }[] = [];
    const result = await runInTransaction(pool, async (tx): Promise<OrderResult<null>> => {
      const [row] = await tx.db.select().from(orders).where(where).for("update");
      if (!row) return orderRefused("order_not_found");
      if (row.status === "cancelled") return orderRefused("order_closed");
      if (row.status !== "awaiting_payment") return { ok: true, value: null };
      await lockPhone(tx, row.phone);
      const at = now();
      const inTime = row.expiresAt > at;
      if (inTime || (await unresolvedOf(tx, row.phone, at, row.id)) < OPEN_ORDERS_PER_PHONE) {
        if (!(await keepHold(tx, row.id))) {
          const lines = await linesOf(tx, row.id);
          await holdStock(tx, row.id, lines, null);
        }
      } else {
        await releaseHold(tx, row.id);
      }
      await tx.db.update(orders).set({ status: "payment_review", paymentReference: reference, version: row.version + 1, updatedAt: now() }).where(eq(orders.id, row.id));
      reported.push({ number: row.number, totalMinor: row.totalMinor });
      return { ok: true, value: null };
    });
    if (reported[0] && onPaymentReported) {
      try {
        await onPaymentReported(reported[0]);
      } catch (error) {
        console.error("[orders] the news of a reported payment could not be sent:", error instanceof Error ? error.name : "unknown error");
      }
    }
    return result;
  };

  return {
    /** A shopper places an order. The pieces are kept aside for HOLD_MINUTES. */
    async place(input: PlaceOrderInput): Promise<OrderResult<{ number: number }>> {
      if (!TOKEN.test(input.token)) return orderRefused("invalid_request");
      const customer = checkCustomer(input.customer);
      if (!customer.ok) return customer;
      const { lines } = input;
      const ids = new Set(lines.map((l) => l.variantId));
      if (lines.length === 0 || lines.length > ORDER_LINES_MAX || ids.size !== lines.length || lines.some((l) => !UUID.test(l.variantId) || !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > LINE_QUANTITY_MAX || !Number.isSafeInteger(l.unitMinor) || l.unitMinor < 1)) return orderRefused("invalid_bag");
      const subtotal = lines.reduce((sum, l) => sum + l.unitMinor * l.quantity, 0);
      const tokenHash = hashOf(input.token);
      const { name, phone, city, address, postalCode, note } = customer.value;

      try {
        return await runInTransaction(pool, async (tx): Promise<OrderResult<{ number: number }>> => {
          await lockPhone(tx, phone);
          const [existing] = await tx.db.select({ number: orders.number }).from(orders).where(eq(orders.tokenHash, tokenHash));
          if (existing) return { ok: true, value: { number: existing.number } };

          const [settings] = await tx.db.select().from(paymentSettings).limit(1);
          if (!settings?.enabled) return orderRefused("ordering_closed");
          if (subtotal + settings.shippingMinor !== input.expectedTotalMinor) return orderRefused("price_changed");

          const at = now();
          if ((await unresolvedOf(tx, phone, at)) >= OPEN_ORDERS_PER_PHONE) return orderRefused("too_many_orders");
          // The last step that can refuse: a ticket is used up only by an order that is placed.
          if (settings.verifyPhone && !(input.verification && (await consumeTicket(tx, phone, input.verification, at)))) return orderRefused("verification_required", "phone");

          const [row] = await tx.db
            .insert(orders)
            .values({ tokenHash, customerName: name, phone, city, address, postalCode, note, subtotalMinor: subtotal, shippingMinor: settings.shippingMinor, totalMinor: subtotal + settings.shippingMinor, expiresAt: new Date(at.getTime() + HOLD_MINUTES * 60_000), createdAt: at, updatedAt: at })
            .returning({ id: orders.id, number: orders.number });
          if (!row) throw new Error("order insert returned nothing");
          await tx.db.insert(orderLines).values(lines.map((l, i) => ({ ...l, orderId: row.id, line: i + 1 })));
          if (!(await holdStock(tx, row.id, lines, HOLD_MINUTES))) throw new NotEnoughStock();
          return { ok: true, value: { number: row.number } };
        });
      } catch (error) {
        if (error instanceof NotEnoughStock) return orderRefused("not_enough_stock");
        throw error;
      }
    },

    /** The order behind a secret link, or null. */
    async view(token: string): Promise<ShopperOrder | null> {
      if (!TOKEN.test(token)) return null;
      return viewWhere(eq(orders.tokenHash, hashOf(token)));
    },

    /** An order of a signed-in customer, found by its number and the customer's own mobile number (ADR-050). */
    async viewForPhone(phone: string, number: number): Promise<ShopperOrder | null> {
      if (!Number.isSafeInteger(number)) return null;
      return viewWhere(and(eq(orders.phone, phone), eq(orders.number, number)));
    },

    /** The orders placed with this mobile number, newest first. */
    async listForPhone(phone: string): Promise<MyOrderSummary[]> {
      const at = now();
      const rows = await runInTransaction(pool, (tx) => tx.db.select().from(orders).where(eq(orders.phone, phone)).orderBy(desc(orders.createdAt), desc(orders.id)).limit(ORDER_LIST_MAX));
      return rows.map((row) => ({ number: row.number, state: orderState(row.status as OrderStatus, row.expiresAt, at), totalMinor: row.totalMinor, createdAt: row.createdAt }));
    },

    /**
     * The shopper says they have paid and gives the bank's tracking number. Accepted after the time
     * ran out too: the money may already be on its way, and staff must see it. If the pieces are
     * gone by then, or the mobile number already has as many unresolved orders as it may, the report
     * is taken without keeping pieces aside, and confirming the order looks for them again.
     */
    async reportPayment(token: string, typed: string): Promise<OrderResult<null>> {
      if (!TOKEN.test(token)) return orderRefused("order_not_found");
      return reportWhere(eq(orders.tokenHash, hashOf(token)), typed);
    },

    /** The same, for a signed-in customer's own order. */
    async reportPaymentForPhone(phone: string, number: number, typed: string): Promise<OrderResult<null>> {
      if (!Number.isSafeInteger(number)) return orderRefused("order_not_found");
      return reportWhere(and(eq(orders.phone, phone), eq(orders.number, number)), typed);
    },

    /** Orders for the panel, newest first; `state` narrows them to one state. */
    async list(ctx: RequestContext, state?: OrderState): Promise<OrderSummary[]> {
      await ctx.authorize(COMMERCE_PERMISSIONS.ordersRead);
      const at = now();
      const where =
        state === undefined
          ? undefined
          : state === "expired"
            ? and(eq(orders.status, "awaiting_payment"), sql`${orders.expiresAt} <= ${at}`)
            : state === "awaiting_payment"
              ? and(eq(orders.status, "awaiting_payment"), gt(orders.expiresAt, at))
              : inArray(orders.status, [state]);
      const rows = await runInTransaction(pool, (tx) => tx.db.select().from(orders).where(where).orderBy(desc(orders.createdAt), desc(orders.id)).limit(ORDER_LIST_MAX));
      return rows.map((row) => ({ id: row.id, number: row.number, state: orderState(row.status as OrderStatus, row.expiresAt, at), customerName: row.customerName, totalMinor: row.totalMinor, createdAt: row.createdAt }));
    },

    async get(ctx: RequestContext, id: string): Promise<StaffOrder | null> {
      await ctx.authorize(COMMERCE_PERMISSIONS.ordersRead);
      if (!UUID.test(id)) return null;
      return runInTransaction(pool, async (tx) => {
        const [row] = await tx.db.select().from(orders).where(eq(orders.id, id));
        if (!row) return null;
        return { ...base(row, await linesOf(tx, row.id), now()), id: row.id, version: row.version, customer: { name: row.customerName, phone: row.phone, city: row.city, address: row.address, postalCode: row.postalCode, note: row.note } };
      });
    },

    /** Staff saw the money arrive: the held pieces leave the stock. */
    confirm(ctx: RequestContext, input: { id: string; version: number }) {
      return move(ctx, input, ["payment_review"], "confirmed", "confirm", async (tx, row, items) => {
        const actor = ctx.actor.kind === "user" ? ctx.actor.userId : null;
        const note = `order ${row.number}`;
        if (await sellHold(tx, row.id, actor, note)) return;
        if (!(await holdStock(tx, row.id, items, null)) || !(await sellHold(tx, row.id, actor, note))) throw new NotEnoughStock();
      });
    },

    /** The order will not happen: whatever was kept aside for it is free again. */
    cancel(ctx: RequestContext, input: { id: string; version: number }) {
      return move(ctx, input, ["awaiting_payment", "payment_review"], "cancelled", "cancel", (tx, row) => releaseHold(tx, row.id));
    },

    /** The parcel has left. */
    ship(ctx: RequestContext, input: { id: string; version: number }) {
      return move(ctx, input, ["confirmed"], "shipped", "ship", async () => {});
    },
  };
}

export type Orders = ReturnType<typeof createOrders>;
