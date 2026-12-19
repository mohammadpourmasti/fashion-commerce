import { eq } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";
import type { AuditTrail } from "@/shared/kernel/audit";
import type { RequestContext } from "@/shared/kernel/authorization";

import { normalizeCardNumber, normalizePhone, orderRefused, type OrderIssue, type OrderResult } from "../domain/orders";
import { COMMERCE_PERMISSIONS } from "../domain/permissions";
import { PRICE_MAX_MINOR } from "../domain/pricing";
import { paymentSettings } from "../infrastructure/schema";

export interface PaymentSettings {
  readonly cardNumber: string;
  readonly holderName: string;
  readonly bankName: string;
  readonly shippingMinor: number;
  /** How a shopper reaches the shop about an order; shown on the order's page. */
  readonly contact: string;
  /** The mobile number that is texted when a shopper reports a payment; empty for nobody. */
  readonly notifyPhone: string;
  /** Shoppers must confirm their mobile number with an SMS code before ordering. */
  readonly verifyPhone: boolean;
  readonly enabled: boolean;
  readonly version: number;
}

export interface PaymentSettingsInput {
  readonly cardNumber: string;
  readonly holderName: string;
  readonly bankName: string;
  /** Null marks something typed that could not be read as an amount. */
  readonly shippingMinor: number | null;
  readonly contact: string;
  readonly notifyPhone: string;
  readonly verifyPhone: boolean;
  readonly enabled: boolean;
  /** The version the form showed; 0 when nothing was saved yet. */
  readonly version: number;
}

export interface PaymentSettingsOptions {
  readonly pool: Pool;
  readonly audit?: AuditTrail;
  /** Whether an SMS service is set up (ADR-049): without one, confirming mobile numbers cannot be switched on. */
  readonly smsConfigured?: boolean;
}

/** The card shoppers pay to, the shipping fee and whether ordering is open (ADR-048). */
export function createPaymentSettings({ pool, audit, smsConfigured = false }: PaymentSettingsOptions) {
  const read = async (): Promise<PaymentSettings | null> => {
    const rows = await runInTransaction(pool, (tx) => tx.db.select().from(paymentSettings).limit(1));
    const row = rows[0];
    return row ? { cardNumber: row.cardNumber, holderName: row.holderName, bankName: row.bankName, shippingMinor: row.shippingMinor, contact: row.contact, notifyPhone: row.notifyPhone, verifyPhone: row.verifyPhone, enabled: row.enabled, version: row.version } : null;
  };

  return {
    smsConfigured,

    /** For the panel. Null until the owner has saved a card. */
    async get(ctx: RequestContext): Promise<PaymentSettings | null> {
      await ctx.authorize(COMMERCE_PERMISSIONS.paymentsManage);
      return read();
    },

    /**
     * For the shop, without a permission: whether orders are taken, what shipping costs and whether
     * shoppers confirm their number. Never the card. Asking for codes with no SMS service set up
     * would leave nobody able to order, so then the shop is closed instead.
     */
    async shopTerms(): Promise<{ open: boolean; shippingMinor: number; verifyPhone: boolean }> {
      const settings = await read();
      const verifyPhone = settings?.verifyPhone === true;
      return { open: settings?.enabled === true && (!verifyPhone || smsConfigured), shippingMinor: settings?.shippingMinor ?? 0, verifyPhone };
    },

    /** Where news of a reported payment is texted: for the composition root, never for a page. */
    async notifyTarget(): Promise<string> {
      return (await read())?.notifyPhone ?? "";
    },

    async save(ctx: RequestContext, input: PaymentSettingsInput): Promise<OrderResult<{ version: number }>> {
      await ctx.authorize(COMMERCE_PERMISSIONS.paymentsManage);
      const issues: OrderIssue[] = [];
      const cardNumber = normalizeCardNumber(input.cardNumber);
      const holderName = input.holderName.trim();
      const bankName = input.bankName.trim();
      const contact = input.contact.trim();
      const typedNotify = input.notifyPhone.trim();
      const notifyPhone = typedNotify ? (normalizePhone(typedNotify) ?? "") : "";
      if (typedNotify && !notifyPhone) issues.push({ code: "invalid_notify_phone", path: "notifyPhone" });
      if (input.verifyPhone && !smsConfigured) issues.push({ code: "sms_not_configured", path: "verifyPhone" });
      if (input.enabled && !contact) issues.push({ code: "contact_required", path: "contact" });
      if (contact.length > 200) issues.push({ code: "text_too_long", path: "contact" });
      if (!cardNumber) issues.push({ code: "invalid_card", path: "cardNumber" });
      if (!holderName) issues.push({ code: "holder_required", path: "holderName" });
      if (holderName.length > 120) issues.push({ code: "text_too_long", path: "holderName" });
      if (bankName.length > 120) issues.push({ code: "text_too_long", path: "bankName" });
      const shippingMinor = input.shippingMinor;
      if (shippingMinor === null || !Number.isSafeInteger(shippingMinor) || shippingMinor < 0 || shippingMinor > PRICE_MAX_MINOR) issues.push({ code: "invalid_shipping", path: "shipping" });
      if (!cardNumber || shippingMinor === null || issues.length > 0) return { ok: false, issues };

      return runInTransaction(pool, async (tx): Promise<OrderResult<{ version: number }>> => {
        const [before] = await tx.db.select().from(paymentSettings).for("update");
        if ((before?.version ?? 0) !== input.version) return orderRefused("settings_changed");
        const next = { cardNumber, holderName, bankName, shippingMinor, contact, notifyPhone, verifyPhone: input.verifyPhone, enabled: input.enabled };
        if (before && before.cardNumber === cardNumber && before.holderName === holderName && before.bankName === bankName && before.shippingMinor === shippingMinor && before.contact === contact && before.notifyPhone === notifyPhone && before.verifyPhone === input.verifyPhone && before.enabled === input.enabled) {
          return { ok: true, value: { version: before.version } };
        }
        let version = 1;
        if (before) {
          version = before.version + 1;
          await tx.db.update(paymentSettings).set({ ...next, version, updatedAt: new Date() }).where(eq(paymentSettings.id, true));
        } else {
          // Of two first saves made at once, the second finds the first's row and is told to reload.
          const made = await tx.db.insert(paymentSettings).values({ ...next, updatedAt: new Date() }).onConflictDoNothing().returning({ version: paymentSettings.version });
          if (made.length === 0) return orderRefused("settings_changed");
        }
        // The last four digits say which card, without writing the number into a log nobody can edit.
        await audit?.record(tx, ctx, { type: "commerce.payment.settings", outcome: "success", metadata: { card: cardNumber.slice(-4) } });
        return { ok: true, value: { version } };
      });
    },
  };
}

export type PaymentSettingsService = ReturnType<typeof createPaymentSettings>;
