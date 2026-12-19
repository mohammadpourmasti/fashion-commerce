/**
 * Card-to-card orders (ADR-048): the rules for what a shopper and the owner type. Pure functions;
 * problems come back as issues, never as exceptions.
 */

export const ORDER_STATUSES = ["awaiting_payment", "payment_review", "confirmed", "shipped", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** An order nobody paid in time shows as `expired`; it is stored as awaiting_payment. */
export type OrderState = OrderStatus | "expired";

export function orderState(status: OrderStatus, expiresAt: Date, now: Date): OrderState {
  return status === "awaiting_payment" && expiresAt.getTime() <= now.getTime() ? "expired" : status;
}

/** How long the pieces of a new order are kept aside while the shopper pays. */
export const HOLD_MINUTES = 120;
export const ORDER_LINES_MAX = 10;
export const LINE_QUANTITY_MAX = 10;
/** Unpaid orders one mobile number may have open at once, so nobody can put the whole stock aside. */
export const OPEN_ORDERS_PER_PHONE = 3;

export type OrderIssueCode =
  | "name_required"
  | "invalid_phone"
  | "city_required"
  | "address_required"
  | "invalid_postal_code"
  | "text_too_long"
  | "invalid_bag"
  | "invalid_request"
  | "item_unavailable"
  | "not_enough_stock"
  | "price_changed"
  | "too_many_orders"
  | "ordering_closed"
  | "invalid_reference"
  | "order_not_found"
  | "order_closed"
  | "order_changed"
  | "invalid_card"
  | "holder_required"
  | "invalid_shipping"
  | "contact_required"
  | "invalid_notify_phone"
  | "sms_not_configured"
  | "verification_required"
  | "wrong_code"
  | "code_wait"
  | "too_many_codes"
  | "sms_busy"
  | "sms_failed"
  | "sms_unavailable"
  | "settings_changed";

export interface OrderIssue {
  readonly code: OrderIssueCode;
  readonly path: string;
}

export type OrderResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly OrderIssue[] };

export const orderRefused = (code: OrderIssueCode, path = ""): { ok: false; issues: OrderIssue[] } => ({ ok: false, issues: [{ code, path }] });

/** Persian and Arabic-Indic digits as Latin ones: phones here type ۰۹۱۲ as often as 0912. */
export function latinDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (d) => String((d.charCodeAt(0) - (d >= "۰" ? 0x6f0 : 0x660)) % 10));
}

/** An Iranian mobile number as 09xxxxxxxxx, or null. Accepts +98, 0098, spaces and dashes. */
export function normalizePhone(text: string): string | null {
  const digits = latinDigits(text)
    .replace(/[\s()-]/g, "")
    .replace(/^(\+98|0098|98)(?=9)/, "0")
    .replace(/^(?=9\d{9}$)/, "0");
  return /^09\d{9}$/.test(digits) ? digits : null;
}

/** A 16-digit bank card number that passes the Luhn check, or null. */
export function normalizeCardNumber(text: string): string | null {
  const digits = latinDigits(text).replace(/[\s-]/g, "");
  if (!/^\d{16}$/.test(digits)) return null;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    const n = Number(digits[i]) * (i % 2 === 0 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return sum % 10 === 0 ? digits : null;
}

/** The bank's tracking number of a transfer: 4 to 40 letters or digits, or null. */
export function normalizeReference(text: string): string | null {
  const value = latinDigits(text).replace(/\s/g, "");
  return /^[A-Za-z0-9/_-]{4,40}$/.test(value) ? value : null;
}

export interface CustomerInput {
  readonly name: string;
  readonly phone: string;
  readonly city: string;
  readonly address: string;
  readonly postalCode: string;
  readonly note: string;
}

export function checkCustomer(input: CustomerInput): OrderResult<CustomerInput> {
  const issues: OrderIssue[] = [];
  const value = {
    name: input.name.trim(),
    phone: normalizePhone(input.phone) ?? "",
    city: input.city.trim(),
    address: input.address.trim(),
    postalCode: latinDigits(input.postalCode).replace(/[\s-]/g, ""),
    note: input.note.trim(),
  };
  if (!value.name) issues.push({ code: "name_required", path: "name" });
  if (!value.phone) issues.push({ code: "invalid_phone", path: "phone" });
  if (!value.city) issues.push({ code: "city_required", path: "city" });
  if (!value.address) issues.push({ code: "address_required", path: "address" });
  if (!/^\d{10}$/.test(value.postalCode)) issues.push({ code: "invalid_postal_code", path: "postalCode" });
  for (const [path, max] of [["name", 120], ["city", 120], ["address", 500], ["note", 500]] as const) {
    if (value[path].length > max) issues.push({ code: "text_too_long", path });
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, value };
}
