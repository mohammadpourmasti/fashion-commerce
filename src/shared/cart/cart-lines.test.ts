import { describe, expect, it } from "vitest";

import {
  cartCount, cartSubtotalAgainst, MAX_LINE_QUANTITY, parseCartAgainst, parseStoredIds, parseStoredLines,
  type CartCatalog, type StoredCartLine,
} from "./cart-lines";

// Made-up products that exist in no catalogue of the shop.
const line: StoredCartLine = { productId: "x-1", color: "teal", size: "Q", model: 0, quantity: 2 };
const other: StoredCartLine = { ...line, productId: "x-2" };
const onlyFirst: CartCatalog = (id) => (id === "x-1" ? { colors: ["teal"], sizes: ["Q"], modelCount: 1, unitPriceMinor: 500 } : undefined);
const nothing: CartCatalog = () => undefined;

describe("stored bag lines without a catalogue", () => {
  it("keeps every well-formed line, whatever the product", () => {
    expect(parseStoredLines([line, other])).toEqual([line, other]);
    expect(cartCount(parseStoredLines([line, other]))).toBe(4);
  });

  it("merges equal choices in the order of first appearance and keeps the limit", () => {
    expect(parseStoredLines([other, line, { ...other, quantity: 3 }])).toEqual([{ ...other, quantity: 5 }, line]);
    expect(parseStoredLines([{ ...line, quantity: 9 }, { ...line, quantity: 9 }])).toEqual([{ ...line, quantity: MAX_LINE_QUANTITY }]);
  });

  it("drops values that do not have the shape of a line, and extra fields", () => {
    const broken = [
      null, 3, "x", [],
      { ...line, productId: 1 }, { ...line, color: null }, { ...line, size: undefined },
      { ...line, model: "0" }, { ...line, model: -1 }, { ...line, model: 0.5 }, { ...line, model: Number.NaN },
      { ...line, quantity: 0 }, { ...line, quantity: "2" }, { ...line, quantity: Number.POSITIVE_INFINITY },
    ];
    expect(parseStoredLines(broken)).toEqual([]);
    expect(parseStoredLines([{ ...line, priceMinor: 1 }])).toEqual([line]);
    for (const value of [null, undefined, {}, "[]", 5]) expect(parseStoredLines(value)).toEqual([]);
  });

  it("does not change the value it reads", () => {
    const stored = [line, { ...line }, other];
    const copy = structuredClone(stored);
    parseStoredLines(stored);
    parseCartAgainst(stored, nothing);
    expect(stored).toEqual(copy);
  });
});

describe("rules that take a catalogue as an argument", () => {
  it("confirms product, colour, size and style against the catalogue it was given", () => {
    const stored = [line, other, { ...line, color: "red" }, { ...line, size: "R" }, { ...line, model: 1 }];
    expect(parseCartAgainst(stored, onlyFirst)).toEqual([line]);
    expect(parseCartAgainst(stored, nothing)).toEqual([]);
  });

  it("prices only the lines the catalogue knows", () => {
    expect(cartSubtotalAgainst([line, other], onlyFirst)).toEqual({ amountMinor: 1000, currency: "IRR" });
  });
});

describe("stored wishlist ids without a catalogue", () => {
  it("keeps every id once, in the order of first appearance", () => {
    expect(parseStoredIds(["x-2", "x-1", "x-2", 4, null])).toEqual(["x-2", "x-1"]);
    expect(parseStoredIds("x-1")).toEqual([]);
  });
});
