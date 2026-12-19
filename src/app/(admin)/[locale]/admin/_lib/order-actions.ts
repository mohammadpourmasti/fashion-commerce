"use server";

import { getOrders, getPaymentSettings } from "@/composition/store";
import { latinDigits, parseToman } from "@/modules/commerce";

import { runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to orders and to the payment card (ADR-048). Each action reads only its form and goes
 * through runChange; the commerce services check the permission and validate. Every export here is a
 * public endpoint, so each one takes only a form.
 */

const which = (form: FormData) => ({ id: text(form, "id"), version: Number.parseInt(text(form, "version"), 10) });

export async function confirmOrderAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getOrders().confirm(ctx, which(form)),
    (dict) => dict.admin.orders.confirmed,
  );
}

export async function cancelOrderAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getOrders().cancel(ctx, which(form)),
    (dict) => dict.admin.orders.cancelled,
  );
}

export async function shipOrderAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getOrders().ship(ctx, which(form)),
    (dict) => dict.admin.orders.shipped,
  );
}

export async function savePaymentAction(form: FormData): Promise<ChangeState> {
  // An empty field or a zero is free shipping; anything else must read as an amount of toman.
  const typed = text(form, "shipping");
  const free = typed === "" || /^0+$/.test(latinDigits(typed));
  return runChange(
    form,
    (ctx) =>
      getPaymentSettings().save(ctx, {
        cardNumber: text(form, "cardNumber"),
        holderName: text(form, "holderName"),
        bankName: text(form, "bankName"),
        shippingMinor: free ? 0 : (parseToman(typed) ?? null),
        contact: text(form, "contact"),
        notifyPhone: text(form, "notifyPhone"),
        verifyPhone: form.get("verifyPhone") === "yes",
        enabled: form.get("enabled") === "yes",
        version: Number.parseInt(text(form, "version"), 10),
      }),
    (dict) => dict.admin.payment.saved,
  );
}
