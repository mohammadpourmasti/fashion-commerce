"use client";

import { cartCount, parseStoredLines } from "@/shared/cart/cart-lines";
import { parseBag } from "../orders/bag";
import { CART_KEY, json, SHOP_BAG_KEY, useStored } from "./browser-store";

/**
 * The number beside the bag icon. It is on every page, so it counts the stored lines by their shape
 * alone and needs no catalogue. It only reads storage.
 */
export function BagCount({ intl }: { intl: string }) {
  const text = useStored(CART_KEY);
  const real = useStored(SHOP_BAG_KEY);
  const count = (text === null ? 0 : cartCount(parseStoredLines(json(text)))) + (real === null ? 0 : parseBag(json(real)).reduce((sum, item) => sum + item.quantity, 0));
  return <span className="text-sm tabular-nums">{new Intl.NumberFormat(intl).format(count)}</span>;
}
