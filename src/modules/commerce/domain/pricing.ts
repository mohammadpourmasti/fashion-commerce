/**
 * Price rules (ADR-007, ADR-021, ADR-042). Amounts are integer minor units: for IRR, rials. The
 * Command Center shows and takes toman (rials / 10), as shoppers see them. The database checks
 * the same limits.
 */

export const PRICE_MAX_MINOR = 1_000_000_000_000_000;
export const STORE_CURRENCY = "IRR";

export type PriceIssueCode = "invalid_price" | "invalid_compare_at" | "compare_at_not_higher" | "variant_not_found";
export interface PriceIssue {
  readonly code: PriceIssueCode;
  readonly path: string;
}
export type PriceResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly PriceIssue[] };

export interface VariantPrice {
  readonly amountMinor: number;
  /** The earlier price, shown struck through; always higher than the price. */
  readonly compareAtMinor: number | null;
}

/** Invisible direction marks that come along when a formatted Persian number is pasted. */
const DIRECTION_MARKS = /[‎‏؜‪-‮⁦-⁩]/g;
/** Digits in groups of three after the first group, all with the same separator. */
const GROUPED = /^\d{1,3}([,،٬.\s])\d{3}(?:\1\d{3})*$/;

/**
 * A toman amount typed by a person, as rials. Persian, Arabic or Latin digits. Separators between
 * groups of three digits are allowed (comma, Persian comma or thousands mark, dot, space), as are
 * invisible direction marks from pasted text. A blank is `null`; anything else that is not a whole
 * number of toman is refused (`undefined`), so "12.5" is never read as 125.
 */
export function parseToman(raw: string): number | null | undefined {
  const text = raw
    .replace(DIRECTION_MARKS, "")
    .trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (text === "") return null;
  if (!/^\d{1,15}$/.test(text) && !GROUPED.test(text)) return undefined;
  const digits = text.replace(/\D/g, "");
  if (digits.length > 15) return undefined;
  const rials = Number(digits) * 10;
  return rials > 0 && rials <= PRICE_MAX_MINOR ? rials : undefined;
}

const inRange = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= PRICE_MAX_MINOR;

/** Checks a price and an optional earlier price, also when they did not come through parseToman. */
export function checkPrice(amountMinor: number | null | undefined, compareAtMinor: number | null | undefined): PriceResult<VariantPrice> {
  const issues: PriceIssue[] = [];
  if (amountMinor === null || amountMinor === undefined || !inRange(amountMinor)) issues.push({ code: "invalid_price", path: "amount" });
  if (compareAtMinor === undefined || (compareAtMinor !== null && !inRange(compareAtMinor))) issues.push({ code: "invalid_compare_at", path: "compareAt" });
  if (issues.length > 0) return { ok: false, issues };
  if (compareAtMinor !== null && compareAtMinor! <= amountMinor!) return { ok: false, issues: [{ code: "compare_at_not_higher", path: "compareAt" }] };
  return { ok: true, value: { amountMinor: amountMinor!, compareAtMinor: compareAtMinor ?? null } };
}
