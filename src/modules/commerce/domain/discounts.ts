/**
 * Discount rules (ADR-044). A discount takes a percentage or a fixed amount off a variant's price,
 * for everything, one category (with its subcategories) or one product. Discounts do not stack:
 * the one that gives the lowest price wins. One with a code applies only when the code is given.
 * Amounts are integer minor units (rials); a discounted price is a whole number of toman.
 */
import { PRICE_MAX_MINOR } from "./pricing";

export type DiscountKind = "percent" | "amount";
export type DiscountScope = "all" | "category" | "product";
export type DiscountStatus = "active" | "paused";
export type DiscountState = "running" | "scheduled" | "ended" | "paused";

export const DISCOUNT_PERCENT_MAX = 90;
export const DISCOUNT_NAME_MAX = 120;

export interface DiscountRule {
  readonly name: string;
  /** Upper-case; null for a discount that applies by itself. */
  readonly code: string | null;
  readonly kind: DiscountKind;
  /** A whole percentage, or an amount in minor units. */
  readonly value: number;
  readonly scope: DiscountScope;
  /** The category or product; null for everything. */
  readonly targetId: string | null;
  readonly startsAt: Date | null;
  /** The first moment it no longer applies. */
  readonly endsAt: Date | null;
}

export type DiscountIssueCode =
  | "discount_name"
  | "discount_code"
  | "discount_code_taken"
  | "discount_percent"
  | "discount_amount"
  | "discount_target"
  | "discount_dates"
  | "discount_date_order"
  | "discount_changed"
  | "discount_not_found";
export interface DiscountIssue {
  readonly code: DiscountIssueCode;
  readonly path: string;
}
export type DiscountResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly DiscountIssue[] };

const toLatinDigits = (raw: string) => raw.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** A typed code: upper-case, Latin digits. `null` for a blank, `undefined` if it cannot be a code. */
export function normalizeCode(raw: string): string | null | undefined {
  const text = toLatinDigits(raw).trim().toUpperCase();
  if (text === "") return null;
  return /^[A-Z0-9_-]{3,24}$/.test(text) ? text : undefined;
}

/** A typed percentage (with or without a percent sign), or `undefined`. */
export function parsePercent(raw: string): number | undefined {
  const text = toLatinDigits(raw).replace(/[%٪‎‏؜]/g, "").trim();
  if (!/^\d{1,2}$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 1 && value <= DISCOUNT_PERCENT_MAX ? value : undefined;
}

/**
 * Checks a discount as it came from a form: `undefined` marks something that was typed but could
 * not be read. Reports every problem, so one save shows them all.
 */
export function checkDiscount(input: {
  name: string;
  code: string | null | undefined;
  kind: string;
  value: number | null | undefined;
  scope: string;
  targetId: string | null;
  startsAt: Date | null | undefined;
  endsAt: Date | null | undefined;
}): DiscountResult<DiscountRule> {
  const issues: DiscountIssue[] = [];
  const add = (code: DiscountIssueCode, path: string) => issues.push({ code, path });
  const name = input.name.trim();
  if (name.length < 1 || name.length > DISCOUNT_NAME_MAX) add("discount_name", "name");
  if (input.code === undefined || (input.code !== null && !/^[A-Z0-9_-]{3,24}$/.test(input.code))) add("discount_code", "code");
  const whole = typeof input.value === "number" && Number.isSafeInteger(input.value) && input.value > 0;
  if (input.kind === "percent") {
    if (!whole || input.value! > DISCOUNT_PERCENT_MAX) add("discount_percent", "value");
  } else if (input.kind !== "amount" || !whole || input.value! > PRICE_MAX_MINOR) {
    add("discount_amount", "value");
  }
  const scope = input.scope === "category" || input.scope === "product" || input.scope === "all" ? input.scope : null;
  if (!scope || (scope === "all") !== (input.targetId === null)) add("discount_target", "target");
  if (input.startsAt === undefined || input.endsAt === undefined) add("discount_dates", "startsAt");
  else if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) add("discount_date_order", "endsAt");
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    value: { name, code: input.code!, kind: input.kind as DiscountKind, value: input.value!, scope: scope!, targetId: input.targetId, startsAt: input.startsAt!, endsAt: input.endsAt! },
  };
}

export function discountState(discount: { status: DiscountStatus; startsAt: Date | null; endsAt: Date | null }, now: Date): DiscountState {
  if (discount.endsAt && discount.endsAt <= now) return "ended";
  if (discount.status === "paused") return "paused";
  if (discount.startsAt && discount.startsAt > now) return "scheduled";
  return "running";
}

/**
 * The price after one discount, in whole toman (rounded in the shopper's favour), or null when it
 * cannot apply: a fixed amount that is not smaller than the price never makes something free.
 */
export function discountedPrice(priceMinor: number, discount: { kind: DiscountKind; value: number }): number | null {
  const raw = discount.kind === "percent" ? Number((BigInt(priceMinor) * BigInt(100 - discount.value)) / 100n) : priceMinor - discount.value;
  const rounded = raw - (raw % 10);
  return rounded > 0 && rounded < priceMinor ? rounded : null;
}

/** The discount that gives the lowest price for one product now, or null. */
export function bestDiscount<D extends DiscountRule & { readonly status: DiscountStatus }>(
  priceMinor: number,
  discounts: readonly D[],
  at: { now: Date; productId: string; categoryIds: readonly string[]; code?: string | null },
): { readonly discount: D; readonly priceMinor: number } | null {
  let best: { discount: D; priceMinor: number } | null = null;
  for (const discount of discounts) {
    if (discountState(discount, at.now) !== "running") continue;
    if (discount.code !== null && discount.code !== (at.code ?? null)) continue;
    if (discount.scope === "product" && discount.targetId !== at.productId) continue;
    if (discount.scope === "category" && !at.categoryIds.includes(discount.targetId ?? "")) continue;
    const after = discountedPrice(priceMinor, discount);
    if (after !== null && (best === null || after < best.priceMinor)) best = { discount, priceMinor: after };
  }
  return best;
}
