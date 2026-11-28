"use client";

import { useMemo, useSyncExternalStore } from "react";
import { addToCart, findDemoProduct, parseCart, removeLine, setLineQuantity, type CartLine } from "@/modules/commerce";

/** The demo bag and wishlist live in this browser only. Storage can be unavailable, so memory backs it. */
const CART_KEY = "avenor.demo.cart";
const WISH_KEY = "avenor.demo.wishlist";
const memory = new Map<string, string>();
/** Keys whose latest value the browser refused to save; for these, memory is newer than storage. */
const unsaved = new Set<string>();
const listeners = new Set<() => void>();

function read(key: string): string {
  if (unsaved.has(key)) return memory.get(key) ?? "[]";
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? "[]";
  } catch {
    return memory.get(key) ?? "[]";
  }
}

function write(key: string, value: unknown) {
  const text = JSON.stringify(value);
  memory.set(key, text);
  try {
    window.localStorage.setItem(key, text);
    unsaved.delete(key);
  } catch {
    // Private mode, full or blocked storage: the memory copy keeps this visit working.
    unsaved.add(key);
  }
  for (const notify of listeners) notify();
}

/** Another tab changed storage (a null key means it was cleared): its value is now the newest. */
function forget(key: string | null) {
  for (const k of key === null ? [CART_KEY, WISH_KEY] : [key]) {
    unsaved.delete(k);
    memory.delete(k);
  }
}

/** Exported for the unit tests; components use the hooks below. */
export function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    forget(event.key);
    notify();
  };
  listeners.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

/** Known product ids only, each once, in the order of first appearance. */
const parseWishlist = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string" && findDemoProduct(v) !== undefined))] : [];

/** `null` while rendering on the server and before hydration. */
function useStored(key: string): string | null {
  return useSyncExternalStore(subscribe, () => read(key), () => null);
}

export function useCart() {
  const text = useStored(CART_KEY);
  const lines = useMemo(() => (text === null ? null : parseCart(json(text))), [text]);
  const current = () => parseCart(json(read(CART_KEY)));
  return {
    lines,
    add: (line: CartLine) => {
      const outcome = addToCart(current(), line);
      write(CART_KEY, outcome.cart);
      return outcome;
    },
    setQuantity: (key: string, quantity: number) => write(CART_KEY, setLineQuantity(current(), key, quantity)),
    remove: (key: string) => write(CART_KEY, removeLine(current(), key)),
  };
}

export function useWishlist() {
  const text = useStored(WISH_KEY);
  const ids = useMemo(() => (text === null ? null : parseWishlist(json(text))), [text]);
  return {
    ids,
    toggle: (id: string) => {
      const now = parseWishlist(json(read(WISH_KEY)));
      write(WISH_KEY, now.includes(id) ? now.filter((v) => v !== id) : [...now, id]);
    },
  };
}
