"use client";

import { useMemo } from "react";
import { addToCart, parseStoredIds, removeLine, setLineQuantity, type StoredCartLine } from "@/shared/cart/cart-lines";
import { CART_KEY, json, read, useStored, WISH_KEY, write } from "./browser-store";

/**
 * The bag and wishlist as kept in this browser, with no catalogue. Each change reads the stored value,
 * applies one rule from `@/shared/cart/cart-lines` and writes the result back.
 *
 * Which entries count is decided by the `parse` argument, and only there: a caller with a catalogue
 * passes a parser that checks it, so entries the catalogue does not have are dropped from the result
 * and from the next write. Code that has no catalogue passes `parseStoredLines` and `parseStoredIds`
 * (the wishlist default), which keep every well-formed entry, so it never removes what the shopper
 * saved. The cart parser has no default on purpose, so every caller decides whether a catalogue
 * applies. Pass a stable function (module-level, or memoised on its inputs as `storage.ts` does): a
 * new one on each render recomputes the result.
 * This file must not import a catalogue.
 */
export function useStoredCart<L extends StoredCartLine>(parse: (value: unknown) => L[]) {
  const text = useStored(CART_KEY);
  const lines = useMemo(() => (text === null ? null : parse(json(text))), [text, parse]);
  const current = () => parse(json(read(CART_KEY)));
  return {
    lines,
    add: (line: L) => {
      const outcome = addToCart(current(), line);
      write(CART_KEY, outcome.cart);
      return outcome;
    },
    setQuantity: (key: string, quantity: number) => write(CART_KEY, setLineQuantity(current(), key, quantity)),
    remove: (key: string) => write(CART_KEY, removeLine(current(), key)),
  };
}

/** Saved product ids, each once, in the order of first appearance; see useStoredCart for `parse`. */
export function useStoredWishlist(parse: (value: unknown) => string[] = parseStoredIds) {
  const text = useStored(WISH_KEY);
  const ids = useMemo(() => (text === null ? null : parse(json(text))), [text, parse]);
  return {
    ids,
    toggle: (id: string) => {
      const now = parse(json(read(WISH_KEY)));
      write(WISH_KEY, now.includes(id) ? now.filter((v) => v !== id) : [...now, id]);
    },
  };
}
