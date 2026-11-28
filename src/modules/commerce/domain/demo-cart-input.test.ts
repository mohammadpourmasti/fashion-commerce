import { describe, expect, it } from "vitest";

import { addLine, addToCart, lineKey, MAX_LINE_QUANTITY, parseCart, setLineQuantity, type CartLine } from "./demo-cart";

const blazer: CartLine = { productId: "w-blazer", color: "cream", size: "M", model: 0, quantity: 1 };
const large: CartLine = { ...blazer, size: "L" };
const small: CartLine = { ...blazer, size: "S" };
const bag: CartLine[] = [{ ...blazer, quantity: 3 }, large];
const nonFinite = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

describe("demo cart quantity input", () => {
  it.each(nonFinite)("addLine ignores %s for a new and for an existing line", (quantity) => {
    const before = structuredClone(bag);
    expect(addLine([], { ...blazer, quantity })).toEqual([]);
    expect(addLine(bag, { ...small, quantity })).toEqual(before);
    expect(addLine(bag, { ...blazer, quantity })).toEqual(before);
    expect(bag).toEqual(before);
  });

  it.each(nonFinite)("setLineQuantity keeps the old quantity for %s", (quantity) => {
    const before = structuredClone(bag);
    expect(setLineQuantity(bag, lineKey(blazer), quantity)).toEqual(before);
    expect(bag).toEqual(before);
  });

  it.each(nonFinite)("addToCart reports nothing added for %s", (quantity) => {
    expect(addToCart(bag, { ...blazer, quantity })).toMatchObject({ cart: bag, added: 0 });
  });

  it("keeps working normally after an ignored value", () => {
    const cart = addLine(addLine(bag, { ...blazer, quantity: Number.NaN }), { ...blazer, quantity: 2 });
    expect(cart).toEqual([{ ...blazer, quantity: 5 }, large]);
  });

  it.each([
    [1, 1],
    [4, 4],
    [10, 10],
    [11, 10],
    [Number.MAX_VALUE, 10],
    // Unchanged earlier behaviour: zero and negatives become 1, decimals are cut.
    [0, 1],
    [-3, 1],
    [0.5, 1],
    [2.7, 2],
  ])("a finite quantity %s is stored as %s", (quantity, stored) => {
    expect(addLine([], { ...blazer, quantity })[0]?.quantity).toBe(stored);
    expect(setLineQuantity(bag, lineKey(blazer), quantity)[0]?.quantity).toBe(stored);
  });

  it.each([
    [0, 3],
    [0.5, 3],
    [2.7, 5],
    [-2, 1],
    [-9, 1],
  ])("adding %s to a line of 3 still gives %s", (quantity, total) => {
    expect(addLine(bag, { ...blazer, quantity })[0]?.quantity).toBe(total);
  });
});

describe("demo cart stored duplicates", () => {
  it("merges several lines of the same choice and keeps the order of first appearance", () => {
    const stored = [{ ...large, quantity: 2 }, blazer, { ...large, quantity: 3 }, small, { ...blazer, quantity: 4 }, large];
    expect(parseCart(stored)).toEqual([
      { ...large, quantity: 6 },
      { ...blazer, quantity: 5 },
      small,
    ]);
  });

  it("caps the combined quantity", () => {
    const six = { ...blazer, quantity: 6 };
    expect(parseCart([six, six, six])).toEqual([{ ...blazer, quantity: MAX_LINE_QUANTITY }]);
    expect(parseCart([{ ...blazer, quantity: 500 }, blazer])).toEqual([{ ...blazer, quantity: MAX_LINE_QUANTITY }]);
    expect(parseCart([six, { ...blazer, quantity: 4 }])).toEqual([{ ...blazer, quantity: MAX_LINE_QUANTITY }]);
  });

  it("keeps lines apart when colour, size, style or product differ", () => {
    const stored: CartLine[] = [blazer, large, { ...blazer, color: "black" }, { ...blazer, model: 1 }, { ...blazer, productId: "w-coat" }];
    const parsed = parseCart(stored);
    // Every variant here must exist in the catalogue, otherwise this test would prove nothing.
    expect(parsed).toEqual(stored);
  });

  it("does not let broken lines add to a merged quantity", () => {
    const broken = [
      null,
      "x",
      { ...blazer, quantity: 0 },
      { ...blazer, quantity: -4 },
      { ...blazer, quantity: Number.NaN },
      { ...blazer, quantity: Number.POSITIVE_INFINITY },
      { ...blazer, quantity: "5" },
      { ...blazer, quantity: undefined },
      { ...blazer, productId: "nope" },
      { ...blazer, model: "0" },
    ];
    expect(parseCart([{ ...blazer, quantity: 2 }, ...broken, { ...blazer, quantity: 3 }])).toEqual([{ ...blazer, quantity: 5 }]);
    expect(parseCart(broken)).toEqual([]);
  });

  it("cuts each stored decimal before adding, as one stored line always was", () => {
    expect(parseCart([{ ...blazer, quantity: 2.7 }, { ...blazer, quantity: 2.7 }])).toEqual([{ ...blazer, quantity: 4 }]);
  });

  it("leaves a merged bag unchanged when read again", () => {
    const once = parseCart([blazer, blazer, large]);
    expect(parseCart(once)).toEqual(once);
  });
});
