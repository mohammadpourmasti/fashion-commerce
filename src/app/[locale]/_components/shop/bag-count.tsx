"use client";

import { cartCount, parseStoredLines } from "@/shared/cart/cart-lines";
import { CART_KEY, json, useStored } from "./browser-store";

/**
 * The number beside the bag icon. It is on every page, so it counts the stored lines by their shape
 * alone and needs no catalogue. It only reads storage.
 */
export function BagCount({ intl }: { intl: string }) {
  const text = useStored(CART_KEY);
  return <span className="text-sm tabular-nums">{new Intl.NumberFormat(intl).format(text === null ? 0 : cartCount(parseStoredLines(json(text))))}</span>;
}
