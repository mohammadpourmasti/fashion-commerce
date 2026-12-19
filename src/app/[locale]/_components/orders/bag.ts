"use client";

import { useMemo } from "react";
import { json, read, SHOP_BAG_KEY, useStored, write } from "../shop/browser-store";

/**
 * The bag for real products (ADR-048): which combinations and how many, kept in this browser only.
 * No names or prices are stored; the server says those each time.
 */
export type BagItem = { readonly slug: string; readonly variantId: string; readonly quantity: number };

export const BAG_LINES_MAX = 10;
export const BAG_QUANTITY_MAX = 10;

/** Every well-formed stored line, one per combination. Whatever else is in storage is dropped. */
export function parseBag(value: unknown): BagItem[] {
  if (!Array.isArray(value)) return [];
  const items = new Map<string, BagItem>();
  for (const line of value as unknown[]) {
    if (typeof line !== "object" || line === null) continue;
    const { slug, variantId, quantity } = line as Record<string, unknown>;
    if (typeof slug !== "string" || !slug || typeof variantId !== "string" || !variantId) continue;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) continue;
    if (items.size < BAG_LINES_MAX || items.has(variantId)) items.set(variantId, { slug, variantId, quantity: Math.min(quantity, BAG_QUANTITY_MAX) });
  }
  return [...items.values()];
}

const current = () => parseBag(json(read(SHOP_BAG_KEY)));

/** False when the bag cannot take another line or another piece of this one. */
export function addToBag(slug: string, variantId: string): boolean {
  const items = current();
  const found = items.find((i) => i.variantId === variantId);
  if (found ? found.quantity >= BAG_QUANTITY_MAX : items.length >= BAG_LINES_MAX) return false;
  write(SHOP_BAG_KEY, found ? items.map((i) => (i.variantId === variantId ? { ...i, quantity: i.quantity + 1 } : i)) : [...items, { slug, variantId, quantity: 1 }]);
  return true;
}

export function setQuantity(variantId: string, quantity: number) {
  write(SHOP_BAG_KEY, parseBag(current().map((i) => (i.variantId === variantId ? { ...i, quantity } : i))));
}

export function removeFromBag(variantId: string) {
  write(SHOP_BAG_KEY, current().filter((i) => i.variantId !== variantId));
}

export function emptyBag() {
  write(SHOP_BAG_KEY, []);
}

/** `null` while rendering on the server and before hydration. */
export function useBag(): BagItem[] | null {
  const text = useStored(SHOP_BAG_KEY);
  return useMemo(() => (text === null ? null : parseBag(json(text))), [text]);
}
