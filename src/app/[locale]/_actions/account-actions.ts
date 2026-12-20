"use server";

import { cookies } from "next/headers";

import { currentCustomer, customerCookie } from "@/composition/customer-session";
import { getCustomers, getOrders, getPhoneVerification } from "@/composition/store";
import { normalizePhone } from "@/modules/commerce";

import { fromThisSite, refused, unavailable, type Refused } from "./guard";

/*
 * A shopper's sign-in with a code texted to their mobile number (ADR-050). The code is asked for
 * with `requestCodeAction` (the same limits as at checkout); here it is checked and a session opens.
 */

export async function signInCustomerAction(phone: unknown, code: unknown): Promise<{ readonly ok: true } | Refused> {
  if (typeof phone !== "string" || typeof code !== "string" || phone.length > 40 || code.length > 20) return refused("wrong_code");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const checked = await getPhoneVerification().verify(phone, code);
    if (!checked.ok) return refused(...checked.issues.map((i) => i.code));
    // The ticket this made is left to run out: signing in needs only the proof.
    const number = normalizePhone(phone);
    if (!number) return refused("invalid_phone");
    const session = await getCustomers().startSession(number);
    const cookie = customerCookie();
    (await cookies()).set(cookie.name, session.token, { path: "/", httpOnly: true, sameSite: "lax", secure: cookie.secure, expires: session.expiresAt });
    return { ok: true };
  } catch (error) {
    return unavailable(error);
  }
}

export async function signOutCustomerAction(): Promise<{ readonly ok: boolean }> {
  if (!(await fromThisSite())) return { ok: false };
  try {
    const cookie = customerCookie();
    const jar = await cookies();
    const token = jar.get(cookie.name)?.value;
    if (token) await getCustomers().endSession(token);
    jar.set(cookie.name, "", { path: "/", httpOnly: true, sameSite: "lax", secure: cookie.secure, maxAge: 0, expires: new Date(0) });
    return { ok: true };
  } catch (error) {
    unavailable(error);
    return { ok: false };
  }
}

/** A signed-in shopper reports the transfer for their own order. */
export async function reportMyPaymentAction(number: unknown, reference: unknown): Promise<{ readonly ok: true } | Refused> {
  if (typeof number !== "number" || !Number.isSafeInteger(number) || typeof reference !== "string" || reference.length > 200) return refused("invalid_reference");
  if (!(await fromThisSite())) return refused("refused");
  try {
    const customer = await currentCustomer();
    if (!customer) return refused("sign_in_needed");
    const result = await getOrders().reportPaymentForPhone(customer.phone, number, reference);
    return result.ok ? { ok: true } : refused(...result.issues.map((i) => i.code));
  } catch (error) {
    return unavailable(error);
  }
}
