import { describe, expect, it } from "vitest";

import { checkPrice, parseToman, PRICE_MAX_MINOR } from "./pricing";

describe("toman typed in the panel", () => {
  it.each([
    ["4850000", 48_500_000],
    ["4,850,000", 48_500_000],
    ["۴٬۸۵۰٬۰۰۰", 48_500_000],
    ["٤٨٥٠٠٠٠", 48_500_000],
    [" 1 250 000 ", 12_500_000],
    ["1.250.000", 12_500_000],
    ["‏۴٬۸۵۰٬۰۰۰‏", 48_500_000],
    ["12", 120],
  ])("%s is %i rials", (raw, rials) => {
    expect(parseToman(raw)).toBe(rials);
  });

  it("treats a blank as no price", () => {
    expect(parseToman("   ")).toBeNull();
  });

  it.each(["0", "-5", "12a", "1e6", "1/2", "9".repeat(16), "12.5", "99.90", "1,25,000", "1,250.000", "1,2345"])("refuses %s", (raw) => {
    expect(parseToman(raw)).toBeUndefined();
  });

  it("never goes past the largest amount the database takes", () => {
    expect(parseToman(String(PRICE_MAX_MINOR / 10))).toBe(PRICE_MAX_MINOR);
    expect(parseToman(String(PRICE_MAX_MINOR / 10 + 1))).toBeUndefined();
  });
});

describe("a price and its earlier price", () => {
  it("accepts a price alone, or with a higher earlier price", () => {
    expect(checkPrice(1000, null)).toEqual({ ok: true, value: { amountMinor: 1000, compareAtMinor: null } });
    expect(checkPrice(1000, 1500)).toEqual({ ok: true, value: { amountMinor: 1000, compareAtMinor: 1500 } });
  });

  it("needs a price, and an earlier price that is higher", () => {
    expect(checkPrice(null, null)).toMatchObject({ ok: false, issues: [{ code: "invalid_price" }] });
    expect(checkPrice(undefined, undefined)).toMatchObject({ ok: false, issues: [{ code: "invalid_price" }, { code: "invalid_compare_at" }] });
    expect(checkPrice(1000, 1000)).toMatchObject({ ok: false, issues: [{ code: "compare_at_not_higher" }] });
    expect(checkPrice(1000, 900)).toMatchObject({ ok: false, issues: [{ code: "compare_at_not_higher" }] });
    // Numbers that never went through the parser are checked too.
    for (const bad of [0, -10, 10.5, PRICE_MAX_MINOR + 10, Number.NaN]) expect(checkPrice(bad, null)).toMatchObject({ ok: false, issues: [{ code: "invalid_price" }] });
    expect(checkPrice(1000, 2000.5)).toMatchObject({ ok: false, issues: [{ code: "invalid_compare_at" }] });
  });
});
