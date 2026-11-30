/**
 * What the shop's browser components receive about products: plain, serialisable values that a server
 * component builds and passes as props. This file must not import a catalogue (only types may come
 * from one), so a component that renders products never carries the sample catalogue into the
 * browser bundle; it shows only what the page handed it.
 */
import type { DemoShape } from "@/modules/commerce";
import { type CartCatalog } from "@/shared/cart/cart-lines";

export type Text = { readonly fa: string; readonly en: string };

export type ColorView = { readonly id: string; readonly hex: string; readonly name: Text };

/** Enough for a tile, a bag line or a wishlist entry. */
export type ProductSummary = {
  readonly id: string;
  readonly collection: string;
  readonly shape: DemoShape;
  readonly name: Text;
  /** Integer rials (IRR); shown in toman. */
  readonly priceMinor: number;
  readonly colors: readonly ColorView[];
  readonly sizes: readonly string[];
  /** Cuts or styles of the same piece; the first is the default. */
  readonly models: readonly Text[];
};

/** Everything the product page shows. */
export type ProductView = ProductSummary & { readonly description: Text; readonly material: Text };

/** The products a page may need to look up by id (the bag, the wishlist). */
export type ShopCatalog = Readonly<Record<string, ProductSummary>>;

/** The cart rules of each product in `catalog`, in the shape the shared cart rules take. */
export function cartCatalogOf(catalog: ShopCatalog): CartCatalog {
  return (productId) => {
    const product = Object.hasOwn(catalog, productId) ? catalog[productId] : undefined;
    return (
      product && {
        colors: product.colors.map((c) => c.id),
        sizes: product.sizes,
        modelCount: product.models.length,
        unitPriceMinor: product.priceMinor,
      }
    );
  };
}

/** One of the product's own colours; bag lines are checked against these, so it is always found. */
export const colorOf = (product: ProductSummary, id: string): ColorView | undefined => product.colors.find((c) => c.id === id);

export const SORTS = ["newest", "price-asc", "price-desc"] as const;
export type Sort = (typeof SORTS)[number];

export type ListingFilters = { shape?: string; color?: string; size?: string; sort: Sort };

/** The choices a listing's filter bar offers, worked out on the server. */
export type ListingOptions = {
  readonly shapes: readonly { readonly id: string; readonly name: Text }[];
  readonly colors: readonly ColorView[];
  readonly sizes: readonly string[];
};

/** Filtering and sorting for a listing. "newest" keeps the given order. */
export function filterProducts<P extends ProductSummary>(products: readonly P[], { shape, color, size, sort }: ListingFilters): P[] {
  const result = products.filter(
    (p) => (!shape || p.shape === shape) && (!color || p.colors.some((c) => c.id === color)) && (!size || p.sizes.includes(size)),
  );
  if (sort !== "newest") result.sort((a, b) => (sort === "price-asc" ? a.priceMinor - b.priceMinor : b.priceMinor - a.priceMinor));
  return result;
}
