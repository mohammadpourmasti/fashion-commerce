import { describe, expect, it } from "vitest";

import {
  cartSubtotal, DEMO_SORTS, demoColors, demoProducts, demoShapes, demoSizes, filterDemoProducts, findDemoProduct, parseCart,
  type CartLine, type DemoCollection, type DemoFilters,
} from "@/modules/commerce";
import { cartSubtotalAgainst, parseCartAgainst } from "@/shared/cart/cart-lines";
import { demoListing, demoShopCatalog, demoSummary, demoView } from "./demo-views";
import { cartCatalogOf, filterProducts, SORTS } from "./shop-view";

/**
 * The browser components now work from the props `demo-views.ts` builds instead of the catalogue
 * itself. These tests hold the two to the same answers, so the demo shop behaves exactly as before.
 */
const catalog = demoShopCatalog();
const rules = cartCatalogOf(catalog);
const collections: DemoCollection[] = ["women", "children", "accessories", "underwear"];

const everyChoice: CartLine[] = demoProducts.flatMap((p) =>
  p.colors.flatMap((color) => demoSizes[p.sizeScale].flatMap((size) => p.models.map((_, model) => ({ productId: p.id, color, size, model, quantity: 2 })))),
);

describe("the bag rules from props", () => {
  it("accept and reject exactly what the catalogue does", () => {
    const blazer = everyChoice[0]!;
    const stored = [
      ...everyChoice, ...everyChoice,
      { ...blazer, productId: "removed-product" }, { ...blazer, color: "teal" }, { ...blazer, size: "XXL" }, { ...blazer, model: 9 },
      { ...blazer, productId: "__proto__" }, { ...blazer, productId: "toString" }, null, "junk",
    ];
    expect(parseCartAgainst(stored, rules)).toEqual(parseCart(stored));
  });

  it("price the bag exactly as the catalogue does", () => {
    expect(cartSubtotalAgainst(everyChoice, rules)).toEqual(cartSubtotal(everyChoice));
  });

  it("know every product and no other id", () => {
    expect(Object.keys(catalog)).toEqual(demoProducts.map((p) => p.id));
    expect(rules("removed-product")).toBeUndefined();
    expect(rules("constructor")).toBeUndefined();
  });
});

describe("the product props", () => {
  it("carry each product's own colours, sizes, styles and price", () => {
    for (const p of demoProducts) {
      const view = demoView(p);
      expect(view.colors.map((c) => c.id)).toEqual(p.colors);
      expect(view.colors.map((c) => c.hex)).toEqual(p.colors.map((c) => demoColors[c].hex));
      expect(view.sizes).toEqual(demoSizes[p.sizeScale]);
      expect(view.models).toEqual(p.models);
      expect(view).toMatchObject({ id: p.id, shape: p.shape, name: p.name, priceMinor: p.priceMinor, description: p.description, material: p.material });
    }
  });

  it("give tiles no description or material", () => {
    const summary = demoSummary(findDemoProduct("w-blazer")!);
    expect(summary).not.toHaveProperty("description");
    expect(summary).not.toHaveProperty("material");
  });
});

describe("the listing from props", () => {
  it("offers the sorts the catalogue defines", () => {
    expect(SORTS).toEqual(DEMO_SORTS);
  });

  it.each(collections)("filters and sorts %s exactly as the catalogue does", (collection) => {
    const all = demoProducts.filter((p) => p.collection === collection);
    const { products, options } = demoListing(collection);
    expect(products.map((p) => p.id)).toEqual(all.map((p) => p.id));

    // The filter choices the listing used to work out in the browser.
    expect(options.shapes.map((s) => s.id)).toEqual(demoShapes.filter((s) => all.some((p) => p.shape === s)));
    expect(options.colors.map((c) => c.id)).toEqual(Object.keys(demoColors).filter((c) => all.some((p) => (p.colors as readonly string[]).includes(c))));
    expect(options.sizes).toEqual([...new Set(all.flatMap((p) => demoSizes[p.sizeScale] as readonly string[]))].filter((s) => s !== "one"));

    const sizes = ["", ...options.sizes, "nope"];
    const shapes = ["", ...options.shapes.map((s) => s.id)];
    const colors = ["", ...options.colors.map((c) => c.id)];
    for (const sort of DEMO_SORTS) {
      for (const shape of shapes) {
        for (const color of colors) {
          for (const size of sizes) {
            const filters = { sort, shape: shape || undefined, color: color || undefined, size: size || undefined };
            expect(filterProducts(products, filters).map((p) => p.id)).toEqual(filterDemoProducts(all, filters as DemoFilters).map((p) => p.id));
          }
        }
      }
    }
  });
});
