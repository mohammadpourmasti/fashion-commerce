import { describe, expect, it } from "vitest";
import { demoProducts } from "./demo-catalog";
import { isMobile, isPostalCode, validateCheckout } from "./demo-checkout";
import { normalizeSearch, searchDemoProducts, toAsciiDigits } from "./demo-search";

const ids = (q: string) => searchDemoProducts(q).map((p) => p.id);

describe("demo search", () => {
  it("treats Arabic letters, digits and joiners as the Persian spelling", () => {
    expect(normalizeSearch("  كيف‌ها  ")).toBe("کیفها");
    expect(toAsciiDigits("۰۹۱۲٣٤")).toBe("091234");
    expect(ids("كيف")).toEqual(ids("کیف"));
    expect(ids("کیف").length).toBeGreaterThan(0);
  });

  it("needs every word, in either language and ignoring case", () => {
    expect(ids("کت آوا")).toContain("w-blazer");
    expect(ids("BLAZER")).toContain("w-blazer");
    expect(ids("کت ناموجود")).toEqual([]);
  });

  it("returns nothing for an empty query", () => {
    expect(ids("")).toEqual([]);
    expect(ids("   ")).toEqual([]);
  });
});

describe("demo search matches from the start of a word", () => {
  const collectionsOf = (q: string) => [...new Set(searchDemoProducts(q).map((p) => p.collection))];

  it("does not find a word inside another English word", () => {
    expect(ids("men")).toEqual([]);
    expect(collectionsOf("women")).toEqual(["women"]);
    expect(ids("omen")).toEqual([]);
    expect(ids("lazer")).toEqual([]);
  });

  it("finds English words from their beginning, ignoring case, apostrophes and punctuation", () => {
    expect(collectionsOf("WOM")).toEqual(["women"]);
    expect(collectionsOf("kid")).toEqual(["children"]);
    expect(ids("blaz")).toEqual(["w-blazer", "c-blazer"]);
    expect(ids("girls'")).toContain("c-dress");
    expect(ids("girl\u2019s")).toContain("c-dress");
    expect(ids("blazer, ava")).toEqual(["w-blazer"]);
    expect(ids("crew-neck")).toEqual(ids("crew neck"));
    expect(ids("!!!")).toEqual([]);
  });

  it("finds a half-space compound by either part, joined, spaced or with the half-space", () => {
    for (const q of ["یقه\u200cدار", "یقهدار", "یقه دار", "یقه", "دار"]) expect(ids(q)).toContain("c-shirt");
    for (const q of ["پاشنه\u200cدار", "پاشنهدار", "پاشنه دار", "دار"]) expect(ids(q)).toContain("a-shoe");
    for (const q of ["قهوه\u200cای", "قهوهای", "قهوه ای", "قهو"]) expect(ids(q)).toContain("a-belt");
    expect(ids("پارچه\u200cای")).toContain("w-trousers");
  });

  it("does not find a Persian word inside another word", () => {
    expect(collectionsOf("زن")).toEqual(["women"]);
    expect(ids("قه\u200cدار")).toEqual([]);
    expect(ids("هدار")).toEqual([]);
  });

  it("keeps Persian spelling variants and vowel marks working", () => {
    expect(ids("كت آوا")).toEqual(["w-blazer"]);
    expect(ids("کت اوا")).toEqual(["w-blazer"]);
    expect(ids("رز")).toContain("a-shoe");
    expect(ids("رُز")).toContain("a-shoe");
  });

  it("applies the same rule to a single letter, with no minimum length", () => {
    expect(ids("a").length).toBeGreaterThan(0);
    expect(ids("ک").length).toBeGreaterThan(0);
    expect(ids("a").length).toBeLessThan(demoProducts.length);
    expect(ids("w")).toContain("w-blazer");
  });
});

describe("demo checkout", () => {
  const valid = { name: "نام آزمایشی", mobile: "۰۹۱۲۰۰۰۰۰۰۰", province: "تهران", city: "تهران", address: "نشانی آزمایشی", postalCode: "۱۲۳۴۵۶۷۸۹۰" };

  it("accepts mobile numbers and postal codes with Persian digits", () => {
    expect(validateCheckout(valid)).toEqual({});
    expect(isMobile("+98 912 000 0000")).toBe(true);
    expect(isMobile("02100000000")).toBe(false);
    expect(isPostalCode("12345-67890")).toBe(true);
    expect(isPostalCode("12345")).toBe(false);
  });

  it("reports empty and malformed fields", () => {
    expect(validateCheckout({ ...valid, name: " ", mobile: "123", postalCode: "" })).toEqual({ name: "required", mobile: "mobile", postalCode: "required" });
  });
});
