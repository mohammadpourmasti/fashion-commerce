import type { Locale } from "@/shared/i18n/config";

/**
 * Public product URL: `/{locale}/products/{slug}` (ADR-031: slugs are per locale; Persian-script
 * slugs are percent-encoded). The catalog resolves a slug from any locale and returns the canonical
 * one, so the product page redirects when it differs.
 */
export function productHref(locale: Locale, slug: string): string {
  return `/${locale}/products/${encodeURIComponent(slug)}`;
}

/** Route params may arrive percent-encoded; a malformed sequence simply won't match any product. */
export function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
