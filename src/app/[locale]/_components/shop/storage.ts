"use client";

import { useMemo } from "react";
import { parseCartAgainst, parseStoredIds } from "@/shared/cart/cart-lines";
import { subscribe } from "./browser-store";
import { cartCatalogOf, type ShopCatalog } from "./shop-view";
import { useStoredCart, useStoredWishlist } from "./stored-bag";

/**
 * The bag and wishlist of the demo shop: the stored values checked against the products the page
 * was given (`catalog`, built on the server). Reading and writing storage is in `stored-bag.ts`;
 * this file only supplies the checks. Writes keep only what `catalog` confirms, so pass every
 * product the shop sells, never a partial list.
 */
export { subscribe };

export function useCart(catalog: ShopCatalog) {
  const parse = useMemo(() => {
    const rules = cartCatalogOf(catalog);
    return (value: unknown) => parseCartAgainst(value, rules);
  }, [catalog]);
  return useStoredCart(parse);
}

export function useWishlist(catalog: ShopCatalog) {
  // Known product ids only, each once, in the order of first appearance.
  const parse = useMemo(() => (value: unknown) => parseStoredIds(value).filter((id) => Object.hasOwn(catalog, id)), [catalog]);
  return useStoredWishlist(parse);
}
