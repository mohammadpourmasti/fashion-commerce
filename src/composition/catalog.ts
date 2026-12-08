import { randomBytes } from "node:crypto";

import { createCatalog, slugify, type AttributeView, type Catalog, type CatalogIssue, type TranslationInput } from "@/modules/catalog";
import type { RequestContext } from "@/shared/kernel/authorization";
import { getPool } from "@/shared/db/client";

/**
 * The process-wide catalog, for the storefront and the Command Center. The pool is created lazily
 * on the first call (never at import time), so a missing DATABASE_URL only fails when a page
 * actually reads the catalog, and callers handle that. Server-only.
 */
const globalForCatalog = globalThis as typeof globalThis & { __fashionCommerceCatalog?: Catalog };

export function getCatalog(): Catalog {
  globalForCatalog.__fashionCommerceCatalog ??= createCatalog({ pool: getPool() });
  return globalForCatalog.__fashionCommerceCatalog;
}

export type CatalogKeyKind = "category" | "brand" | "attribute" | "value";

/**
 * A key for a new category, brand, attribute or value, so staff never have to invent one. It is
 * made from the English name when there is one (a Persian name gives only a short prefix) plus a
 * short random suffix, so two items with the same name never clash. Keys are internal and never change.
 */
export function keyFromName(kind: CatalogKeyKind, name: string, random: () => string = () => randomBytes(3).toString("hex")): string {
  const separator = kind === "attribute" ? "_" : "-";
  // Slugs may keep Persian letters; keys are ASCII only, so a Persian name leaves just the prefix.
  const ascii = (slugify(name) ?? "").replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const base = ascii.replace(/-/g, separator).slice(0, 40).replace(/[-_]+$/, "");
  const start = /^[a-z]/.test(base) ? base : `${kind[0]}${base ? separator + base : ""}`;
  return `${start}${separator}${random()}`;
}

export type AxisKindChoice = "color" | "size";

/**
 * The store has one colour list and one size list, each under a fixed key, so the database itself
 * stops a second one from being made (two people adding the first colour at the same moment).
 */
export const AXIS_KEYS: Readonly<Record<AxisKindChoice, string>> = { color: "color", size: "size" };

/** The store's colour or size list, archived or not, or undefined before its first value. */
export async function findAxis(catalog: Catalog, ctx: RequestContext, kind: AxisKindChoice): Promise<AttributeView | undefined> {
  return (await catalog.attributes.list(ctx)).find((a) => a.key === AXIS_KEYS[kind]);
}

/**
 * The colour or size list to add a value to, made the first time. An archived list is reported,
 * never replaced: replacing it would hide every value it holds.
 */
export async function ensureAxis(
  catalog: Catalog,
  ctx: RequestContext,
  kind: AxisKindChoice,
  names: { readonly fa: string; readonly en: string },
): Promise<{ ok: true; attributeId: string } | { ok: false; issues: readonly CatalogIssue[] }> {
  const usable = (view: AttributeView) =>
    view.status === "active" ? { ok: true as const, attributeId: view.id } : { ok: false as const, issues: [{ code: "attribute_archived" as const, path: "kind" }] };
  const existing = await findAxis(catalog, ctx, kind);
  if (existing) return usable(existing);
  const created = await catalog.attributes.create(ctx, {
    key: AXIS_KEYS[kind],
    usage: "variant_axis",
    valueType: "select",
    axisKind: kind,
    translations: [
      { locale: "fa", name: names.fa },
      { locale: "en", name: names.en },
    ],
  });
  if (created.ok) return { ok: true, attributeId: created.value.attributeId };
  // Someone else made it in the meantime: use theirs.
  const winner = created.issues.some((i) => i.code === "key_taken") ? await findAxis(catalog, ctx, kind) : undefined;
  return winner ? usable(winner) : created;
}

type StoredTranslation = { readonly locale: string; readonly name: string; readonly slug?: string | null; readonly description?: string; readonly seoTitle?: string | null; readonly seoDescription?: string | null };

/**
 * The names typed in a form, laid over what is stored: a rename keeps each language's web address,
 * description and search texts. An empty English name removes the English translation (and with
 * it the English page); Persian is always sent, so the catalog can say when it is missing.
 */
export function mergeNames(typed: { readonly fa: string; readonly en: string }, stored: readonly StoredTranslation[] = []): TranslationInput[] {
  return (["fa", "en"] as const).flatMap((locale) => {
    const name = typed[locale].trim();
    if (locale === "en" && name === "") return [];
    const before = stored.find((t) => t.locale === locale);
    return [{ ...before, locale, name }];
  });
}

/** The list with the item at `index` moved one place "up" or "down"; unchanged at either end or for anything else. */
export function moveOne<T>(items: readonly T[], index: number, direction: string): T[] {
  const target = direction === "up" ? index - 1 : direction === "down" ? index + 1 : -1;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
