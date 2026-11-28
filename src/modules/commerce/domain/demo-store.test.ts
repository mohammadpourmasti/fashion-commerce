import { describe, expect, it } from "vitest";

import { addLine, addToCart, cartCount, cartSubtotal, lineKey, MAX_LINE_QUANTITY, parseCart, removeLine, setLineQuantity, type CartLine } from "./demo-cart";
import { demoProducts, filterDemoProducts, findDemoProduct, relatedDemoProducts } from "./demo-catalog";

const blazer: CartLine = { productId: "w-blazer", color: "cream", size: "M", model: 0, quantity: 1 };

describe("demo catalogue", () => {
  it("has unique ids, whole-rial prices and products in every collection", () => {
    expect(new Set(demoProducts.map((p) => p.id)).size).toBe(demoProducts.length);
    expect(demoProducts.every((p) => Number.isSafeInteger(p.priceMinor) && p.priceMinor > 0)).toBe(true);
    expect(new Set(demoProducts.map((p) => p.collection)).size).toBe(4);
  });

  it("filters by type, colour and size, and sorts by price", () => {
    const women = demoProducts.filter((p) => p.collection === "women");
    expect(filterDemoProducts(women, { shape: "dress", sort: "newest" }).map((p) => p.id)).toEqual(["w-dress"]);
    expect(filterDemoProducts(women, { color: "navy", size: "M", sort: "newest" }).map((p) => p.id)).toEqual(["w-dress"]);
    expect(filterDemoProducts(women, { size: "70B", sort: "newest" })).toEqual([]);
    const prices = filterDemoProducts(women, { sort: "price-asc" }).map((p) => p.priceMinor);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("suggests other pieces from the same collection", () => {
    const related = relatedDemoProducts(findDemoProduct("u-bra")!);
    expect(related).toHaveLength(4);
    expect(related.some((p) => p.id === "u-bra")).toBe(false);
    expect(related.slice(0, 3).every((p) => p.collection === "underwear")).toBe(true);
  });
});

describe("demo cart", () => {
  it("merges the same choice, keeps different choices apart and caps the quantity", () => {
    let cart = addLine(addLine([], blazer), blazer);
    expect(cart).toHaveLength(1);
    cart = addLine(cart, { ...blazer, size: "L" });
    expect(cart).toHaveLength(2);
    expect(cartCount(cart)).toBe(3);
    expect(setLineQuantity(cart, lineKey(blazer), 99)[0]?.quantity).toBe(MAX_LINE_QUANTITY);
    expect(removeLine(cart, lineKey(blazer))).toHaveLength(1);
  });

  it("reports how many pieces were really added", () => {
    const first = addToCart([], { ...blazer, quantity: 8 });
    expect(first).toMatchObject({ added: 8, requested: 8 });

    const partial = addToCart(first.cart, { ...blazer, quantity: 5 });
    expect(partial).toMatchObject({ added: 2, requested: 5 });
    expect(cartCount(partial.cart)).toBe(MAX_LINE_QUANTITY);

    const full = addToCart(partial.cart, blazer);
    expect(full).toMatchObject({ added: 0, requested: 1 });
    expect(full.cart).toEqual(partial.cart);

    // The limit belongs to one choice: another size of a full line is still added in full.
    expect(addToCart(full.cart, { ...blazer, size: "L", quantity: 3 })).toMatchObject({ added: 3, requested: 3 });
    expect(addToCart([], { ...blazer, quantity: 15 })).toMatchObject({ added: MAX_LINE_QUANTITY, requested: 15 });
  });

  it("totals from catalogue prices", () => {
    expect(cartSubtotal([{ ...blazer, quantity: 2 }])).toEqual({ amountMinor: findDemoProduct("w-blazer")!.priceMinor * 2, currency: "IRR" });
  });

  it("drops anything in storage that does not match the catalogue", () => {
    const bad = [null, 5, { ...blazer, productId: "nope" }, { ...blazer, color: "navy" }, { ...blazer, size: "70B" }, { ...blazer, model: 9 }, { ...blazer, quantity: 0 }];
    expect(parseCart([...bad, { ...blazer, quantity: 500, priceMinor: 1 }])).toEqual([{ ...blazer, quantity: MAX_LINE_QUANTITY }]);
    expect(parseCart("garbage")).toEqual([]);
  });
});
