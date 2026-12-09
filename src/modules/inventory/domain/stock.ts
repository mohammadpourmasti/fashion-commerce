/**
 * Stock rules shared by the service and the database (ADR-019, ADR-042). The database checks
 * the same limits, so a value the domain accepts is never refused there for its range.
 */

export const STOCK_MAX = 1_000_000;
export const DEFAULT_LOCATION = "main";
export const STOCK_KINDS = ["receipt", "adjustment", "stocktake", "damage", "return"] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

export type StockIssueCode = "invalid_quantity" | "below_reserved" | "variant_not_found" | "duplicate_request" | "invalid_request" | "stock_changed";
export interface StockIssue {
  readonly code: StockIssueCode;
  readonly path: string;
}
export type StockResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly StockIssue[] };

/**
 * A counted quantity typed by a person: digits only (Persian or Latin), 0 to STOCK_MAX. Anything
 * else (a sign, a decimal point, a blank) is refused rather than guessed.
 */
export function parseQuantity(raw: string): number | null {
  const digits = raw.trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!/^\d{1,7}$/.test(digits)) return null;
  const value = Number(digits);
  return value <= STOCK_MAX ? value : null;
}
