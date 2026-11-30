import { demoColors, demoProducts, demoShapes, demoSizes, demoTypes, type DemoCollection, type DemoProduct } from "@/modules/commerce";
import type { ColorView, ListingOptions, ProductSummary, ProductView, ShopCatalog } from "./shop-view";

/**
 * Server-only: turns sample products into the props the shop's browser components take (ADR-036).
 * Only server components may import this file, and only inside a `demoStoreEnabled()` branch, so the
 * sample catalogue stays on the server and production never sends any of it.
 */

const colorView = (id: keyof typeof demoColors): ColorView => ({ id, hex: demoColors[id].hex, name: demoColors[id].name });

export function demoSummary(product: DemoProduct): ProductSummary {
  return {
    id: product.id,
    collection: product.collection,
    shape: product.shape,
    name: product.name,
    priceMinor: product.priceMinor,
    colors: product.colors.map(colorView),
    sizes: demoSizes[product.sizeScale],
    models: product.models,
  };
}

export function demoView(product: DemoProduct): ProductView {
  return { ...demoSummary(product), description: product.description, material: product.material };
}

/** Every sample product by id, for pages that look products up from the browser's bag or wishlist. */
export function demoShopCatalog(): ShopCatalog {
  return Object.fromEntries(demoProducts.map((p) => [p.id, demoSummary(p)]));
}

/** A collection's products, in catalogue order, and the filter choices they allow. */
export function demoListing(collection: DemoCollection): { products: ProductSummary[]; options: ListingOptions } {
  const all = demoProducts.filter((p) => p.collection === collection);
  return {
    products: all.map(demoSummary),
    options: {
      shapes: demoShapes.filter((s) => all.some((p) => p.shape === s)).map((s) => ({ id: s, name: demoTypes[s] })),
      colors: (Object.keys(demoColors) as (keyof typeof demoColors)[]).filter((c) => all.some((p) => p.colors.includes(c))).map(colorView),
      sizes: [...new Set(all.flatMap((p) => demoSizes[p.sizeScale] as readonly string[]))].filter((s) => s !== "one"),
    },
  };
}
