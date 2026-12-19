import { describe, expect, it } from "vitest";

import { LINE_QUANTITY_MAX, ORDER_LINES_MAX } from "@/modules/commerce";

import { BAG_LINES_MAX, BAG_QUANTITY_MAX, parseBag } from "./bag";

describe("the stored bag", () => {
  it("keeps well-formed lines and drops everything else", () => {
    expect(parseBag([{ slug: "coat", variantId: "a", quantity: 2, price: 1 }, null, "x", { slug: "coat", variantId: "b", quantity: 0 }, { variantId: "c", quantity: 1 }])).toEqual([{ slug: "coat", variantId: "a", quantity: 2 }]);
    expect(parseBag({})).toEqual([]);
  });

  it("has the same limits as an order", () => {
    expect([BAG_LINES_MAX, BAG_QUANTITY_MAX]).toEqual([ORDER_LINES_MAX, LINE_QUANTITY_MAX]);
  });

  it("holds one line per combination, at most ten lines of at most ten pieces", () => {
    expect(parseBag([{ slug: "coat", variantId: "a", quantity: 99 }])[0]?.quantity).toBe(10);
    expect(parseBag(Array.from({ length: 14 }, (_, i) => ({ slug: "coat", variantId: String(i), quantity: 1 })))).toHaveLength(10);
  });
});
