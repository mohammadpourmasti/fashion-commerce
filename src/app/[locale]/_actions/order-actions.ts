"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { bagItemsSchema, placeShopOrder, quoteBag, type BagQuote } from "@/composition/shop-orders";
import { getOrders, getPhoneVerification } from "@/composition/store";
import { publicEnv } from "@/config/env";
import { checkCsrf } from "@/modules/identity";
import { describeError } from "@/shared/db/describe-error";
import { isLocale } from "@/shared/i18n/config";

/*
 * What a shopper's browser may ask for (ADR-048). Every export is a public endpoint: each one checks
 * that the request comes from this site and validates its arguments, and nothing that went wrong is
 * returned raw, only a short code the page has a sentence for.
 */

type Refused = { readonly ok: false; readonly codes: readonly string[] };
const refused = (...codes: string[]): Refused => ({ ok: false, codes });

async function fromThisSite(): Promise<boolean> {
  const h = await headers();
  return checkCsrf({ method: "POST", origin: h.get("origin"), referer: h.get("referer"), secFetchSite: h.get("sec-fetch-site"), siteUrl: publicEnv.NEXT_PUBLIC_SITE_URL }).ok;
}

function unavailable(error: unknown): Refused {
  console.error("[storefront] order request failed:", describeError(error));
  return refused("unavailable");
}

export async function quoteBagAction(locale: string, items: unknown): Promise<{ readonly ok: true; readonly quote: BagQuote } | Refused> {
  const parsed = bagItemsSchema.safeParse(items);
  if (!isLocale(locale) || !parsed.success) return refused("invalid_bag");
  if (!(await fromThisSite())) return refused("refused");
  try {
    return { ok: true, quote: await quoteBag(locale, parsed.data) };
  } catch (error) {
    return unavailable(error);
  }
}

const text = z.string().max(2000);
const orderSchema = z.object({
  token: text,
  customer: z.object({ name: text, phone: text, city: text, address: text, postalCode: text, note: text }),
  items: bagItemsSchema,
  expectedTotalMinor: z.number().int().nonnegative(),
  verification: z.string().max(100).nullable(),
});

export async function placeOrderAction(input: unknown): Promise<{ readonly ok: true } | Refused> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return refused("invalid_bag");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const result = await placeShopOrder(parsed.data);
    return result.ok ? { ok: true } : refused(...result.issues.map((i) => i.code));
  } catch (error) {
    return unavailable(error);
  }
}

export async function requestCodeAction(phone: unknown): Promise<{ readonly ok: true } | Refused> {
  if (typeof phone !== "string" || phone.length > 40) return refused("invalid_phone");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const result = await getPhoneVerification().request(phone);
    return result.ok ? { ok: true } : refused(...result.issues.map((i) => i.code));
  } catch (error) {
    return unavailable(error);
  }
}

export async function verifyCodeAction(phone: unknown, code: unknown): Promise<{ readonly ok: true; readonly ticket: string } | Refused> {
  if (typeof phone !== "string" || typeof code !== "string" || phone.length > 40 || code.length > 20) return refused("wrong_code");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const result = await getPhoneVerification().verify(phone, code);
    return result.ok ? { ok: true, ticket: result.value.ticket } : refused(...result.issues.map((i) => i.code));
  } catch (error) {
    return unavailable(error);
  }
}

export async function reportPaymentAction(token: unknown, reference: unknown): Promise<{ readonly ok: true } | Refused> {
  if (typeof token !== "string" || typeof reference !== "string" || reference.length > 200) return refused("invalid_reference");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const result = await getOrders().reportPayment(token, reference);
    return result.ok ? { ok: true } : refused(...result.issues.map((i) => i.code));
  } catch (error) {
    return unavailable(error);
  }
}
