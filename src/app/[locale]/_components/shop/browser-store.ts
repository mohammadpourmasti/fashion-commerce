"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the demo bag and wishlist are kept: this browser only. Storage can be unavailable, so memory
 * backs it. This file knows nothing about products and must not import a catalogue.
 */
export const CART_KEY = "avenor.demo.cart";
export const WISH_KEY = "avenor.demo.wishlist";
/** The bag for real products (ADR-048). */
export const SHOP_BAG_KEY = "avenoor.bag";
const memory = new Map<string, string>();
/** Keys whose latest value the browser refused to save; for these, memory is newer than storage. */
const unsaved = new Set<string>();
const listeners = new Set<() => void>();

export function read(key: string): string {
  if (unsaved.has(key)) return memory.get(key) ?? "[]";
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? "[]";
  } catch {
    return memory.get(key) ?? "[]";
  }
}

export function write(key: string, value: unknown) {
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
  for (const k of key === null ? [CART_KEY, WISH_KEY, SHOP_BAG_KEY] : [key]) {
    unsaved.delete(k);
    memory.delete(k);
  }
}

/** Exported for the unit tests; components use the hooks. */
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

export function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

/** `null` while rendering on the server and before hydration. */
export function useStored(key: string): string | null {
  return useSyncExternalStore(subscribe, () => read(key), () => null);
}
