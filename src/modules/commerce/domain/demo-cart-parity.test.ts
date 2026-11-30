import { describe, expect, it } from "vitest";

import { cartCount, parseStoredLines } from "@/shared/cart/cart-lines";
import { parseCart, type CartLine } from "./demo-cart";
import { demoProducts, demoSizes } from "./demo-catalog";

/** Every choice the demo shop can put in a bag. */
const everyChoice: CartLine[] = demoProducts.flatMap((p) =>
  p.colors.flatMap((color) => demoSizes[p.sizeScale].flatMap((size) => p.models.map((_, model) => ({ productId: p.id, color, size, model, quantity: 3 })))),
);

describe("the header count (no catalogue) against the bag page (catalogue)", () => {
  it("reads every choice the demo shop can save exactly as the bag page does", () => {
    expect(everyChoice.length).toBeGreaterThan(demoProducts.length);
    const stored = [...everyChoice, ...everyChoice, ...everyChoice, ...everyChoice];
    expect(parseStoredLines(stored)).toEqual(parseCart(stored));
    expect(cartCount(parseStoredLines(stored))).toBe(cartCount(parseCart(stored)));
  });

  it("differs only for well-formed lines the catalogue does not have, which the demo shop never saves", () => {
    const known = everyChoice[0]!;
    const stale = { ...known, productId: "removed-product", quantity: 2 };
    expect(cartCount(parseCart([known, stale]))).toBe(3);
    expect(cartCount(parseStoredLines([known, stale]))).toBe(5);
  });
});
