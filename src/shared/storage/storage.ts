/**
 * Where uploaded files live (ADR-009, ADR-043). The catalog stores only an opaque storage key;
 * a StoragePort turns it into bytes. The local-disk adapter serves development and a single
 * server; an object store (S3) can implement the same port later without touching callers.
 */

/** Same shape the database accepts for `media_assets.storage_key`. */
export const STORAGE_KEY_PATTERN = /^[a-z0-9][a-z0-9/_.-]{0,254}$/;

export const isStorageKey = (key: string): boolean => STORAGE_KEY_PATTERN.test(key) && !key.includes("..") && !key.includes("//");

export interface StoragePort {
  /**
   * Stores bytes under a key. Keys are content-addressed (they contain the file's hash), so a key
   * that already exists holds the same bytes and is left as it is.
   */
  put(key: string, bytes: Uint8Array): Promise<void>;
  /** The stored bytes, or null when the key does not exist. */
  get(key: string): Promise<Uint8Array | null>;
}

const CONTENT_TYPES: Readonly<Record<string, string>> = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", avif: "image/avif" };

/** The content type a key's extension stands for, or null for an extension we never store. */
export function contentTypeOfKey(key: string): string | null {
  const extension = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  return Object.hasOwn(CONTENT_TYPES, extension) ? CONTENT_TYPES[extension]! : null;
}

/** The key of an asset's small version (used for lists and thumbnails). */
export const thumbKeyOf = (key: string): string => key.replace(/\.webp$/, "-480.webp");
