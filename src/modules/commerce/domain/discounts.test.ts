import { describe, expect, it } from "vitest";

import { bestDiscount, checkDiscount, discountedPrice, discountState, normalizeCode, parsePercent, type DiscountRule, type DiscountStatus } from "./discounts";
import { dayAfter, formatStoreDay, parseStoreDay } from "./store-date";

const now = new Date("2026-12-11T12:00:00Z");
const rule = (extra: Partial<DiscountRule & { status: DiscountStatus }> = {}) => ({
  name: "sale",
  code: null,
  kind: "percent" as const,
  value: 20,
  scope: "all" as const,
  targetId: null,
  startsAt: null,
  endsAt: null,
  status: "active" as const,
  ...extra,
});
const at = { now, productId: "p1", categoryIds: ["women", "dresses"] };

describe("discounted prices", () => {
  it("takes a percentage or an amount off, in whole toman, in the shopper's favour", () => {
    expect(discountedPrice(1_000_000, { kind: "percent", value: 20 })).toBe(800_000);
    expect(discountedPrice(999_990, { kind: "percent", value: 33 })).toBe(669_990); // 669 993.3 rials down to whole toman
    expect(discountedPrice(1_000_000, { kind: "amount", value: 150_000 })).toBe(850_000);
    expect(discountedPrice(1_000_000_000_000_000, { kind: "percent", value: 1 })).toBe(990_000_000_000_000); // no float error on the largest price
  });

  it("never makes something free or dearer", () => {
    expect(discountedPrice(100_000, { kind: "amount", value: 100_000 })).toBeNull();
    expect(discountedPrice(100_000, { kind: "amount", value: 200_000 })).toBeNull();
    expect(discountedPrice(10, { kind: "percent", value: 90 })).toBeNull();
  });

  it("gives the single best discount, never two together", () => {
    const list = [rule({ name: "all", value: 10 }), rule({ name: "women", scope: "category", targetId: "women", value: 25 }), rule({ name: "amount", kind: "amount", value: 100_000 })];
    expect(bestDiscount(1_000_000, list, at)).toMatchObject({ priceMinor: 750_000, discount: { name: "women" } });
  });

  it("applies a category or product discount only where it belongs, and a code only when given", () => {
    expect(bestDiscount(1_000_000, [rule({ scope: "category", targetId: "men" }), rule({ scope: "product", targetId: "p2" })], at)).toBeNull();
    expect(bestDiscount(1_000_000, [rule({ scope: "product", targetId: "p1" })], at)?.priceMinor).toBe(800_000);
    const coded = [rule({ code: "VIP", value: 50 })];
    expect(bestDiscount(1_000_000, coded, at)).toBeNull();
    expect(bestDiscount(1_000_000, coded, { ...at, code: "VIP" })?.priceMinor).toBe(500_000);
  });

  it("applies only while running", () => {
    const later = new Date("2026-12-20T00:00:00Z");
    const earlier = new Date("2026-12-01T00:00:00Z");
    expect(discountState(rule({ startsAt: later }), now)).toBe("scheduled");
    expect(discountState(rule({ endsAt: earlier }), now)).toBe("ended");
    expect(discountState(rule({ endsAt: now }), now)).toBe("ended");
    expect(discountState(rule({ status: "paused" }), now)).toBe("paused");
    expect(discountState(rule({ status: "paused", endsAt: earlier }), now)).toBe("ended");
    expect(discountState(rule({ startsAt: earlier, endsAt: later }), now)).toBe("running");
    expect(bestDiscount(1_000_000, [rule({ status: "paused" }), rule({ startsAt: later })], at)).toBeNull();
  });
});

describe("what is typed", () => {
  it("reads codes and percentages, with Persian digits", () => {
    expect(normalizeCode(" yalda-۱۴۰۵ ")).toBe("YALDA-1405");
    expect(normalizeCode("")).toBeNull();
    expect(normalizeCode("a b")).toBeUndefined();
    expect(normalizeCode("یلدا")).toBeUndefined();
    expect(parsePercent("۲۰٪")).toBe(20);
    expect(parsePercent("90")).toBe(90);
    for (const bad of ["", "0", "91", "100", "12.5", "-5", "abc"]) expect(parsePercent(bad), bad).toBeUndefined();
  });

  it("reports every problem of a discount at once", () => {
    const result = checkDiscount({ name: " ", code: undefined, kind: "percent", value: 95, scope: "product", targetId: null, startsAt: undefined, endsAt: null });
    expect(result.ok ? [] : result.issues.map((i) => i.code)).toEqual(["discount_name", "discount_code", "discount_percent", "discount_target", "discount_dates"]);
    const ordered = checkDiscount({ name: "x", code: null, kind: "amount", value: 10, scope: "all", targetId: null, startsAt: now, endsAt: now });
    expect(ordered.ok ? [] : ordered.issues.map((i) => i.code)).toEqual(["discount_date_order"]);
    expect(checkDiscount({ name: "x", code: null, kind: "gift", value: 10, scope: "all", targetId: null, startsAt: null, endsAt: null }).ok).toBe(false);
  });
});

describe("store days", () => {
  it("reads Solar Hijri and Gregorian days as the start of that day in Iran", () => {
    expect(parseStoreDay("۱۴۰۵/۰۱/۰۱")?.toISOString()).toBe("2026-03-20T20:30:00.000Z");
    expect(parseStoreDay("2026-03-21")?.toISOString()).toBe("2026-03-20T20:30:00.000Z");
    expect(parseStoreDay("1405/9/30")?.toISOString()).toBe("2026-12-20T20:30:00.000Z");
    expect(parseStoreDay("")).toBeNull();
  });

  it("refuses days that do not exist", () => {
    // 1403 is a leap year and 1404 is not.
    expect(parseStoreDay("1403/12/30")).toBeInstanceOf(Date);
    for (const bad of ["1404/12/30", "1405/13/01", "1405/07/31", "2026-02-29", "2026/13/01", "tomorrow", "05/01/01", "1405/01-01"]) expect(parseStoreDay(bad), bad).toBeUndefined();
  });

  it("writes a day back as it is typed, and an end day includes the whole day", () => {
    const start = parseStoreDay("1405/09/30")!;
    expect(formatStoreDay(start, "persian")).toBe("1405/09/30");
    expect(formatStoreDay(start, "gregorian")).toBe("2026-12-21");
    expect(formatStoreDay(new Date(dayAfter(start).getTime() - 1), "persian")).toBe("1405/09/30");
  });
});
