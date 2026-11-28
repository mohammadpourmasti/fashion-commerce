import type { Dictionary } from "@/shared/i18n/dictionaries";

/** The four storefront collections. The slug is the URL segment under /{locale} and the campaign image slot. */
export const collections = [{ slug: "women" }, { slug: "children" }, { slug: "accessories" }, { slug: "underwear" }] as const;

export type CollectionSlug = (typeof collections)[number]["slug"];

/**
 * Database category keys. `children` is only the UI/route alias for the `kids` category and is
 * never a database key.
 */
const categoryKeys = { women: "women", children: "kids", accessories: "accessories", underwear: "underwear" } as const satisfies Record<CollectionSlug, string>;

export function collectionCategoryKey(slug: CollectionSlug): (typeof categoryKeys)[CollectionSlug] {
  return categoryKeys[slug];
}

export function collectionName(dict: Dictionary, slug: CollectionSlug): string {
  return dict.nav[slug];
}

export function collectionBody(dict: Dictionary, slug: CollectionSlug): string {
  return dict.home.categories[slug];
}
