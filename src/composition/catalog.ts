import { randomBytes } from "node:crypto";

import { createCatalog, slugify, type AttributeView, type Catalog, type CatalogIssue, type TranslationInput } from "@/modules/catalog";
import type { RequestContext } from "@/shared/kernel/authorization";
import { getPool } from "@/shared/db/client";

import { shopAudit } from "./audit";

/**
 * The process-wide catalog, for the storefront and the Command Center. The pool is created lazily
 * on the first call (never at import time), so a missing DATABASE_URL only fails when a page
 * actually reads the catalog, and callers handle that. Server-only.
 */
const globalForCatalog = globalThis as typeof globalThis & { __fashionCommerceCatalog?: Catalog };

export function getCatalog(): Catalog {
  globalForCatalog.__fashionCommerceCatalog ??= createCatalog({ pool: getPool(), audit: shopAudit });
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

/**
 * A SKU for a new variant: "AV" + eight characters of the product's id + a running number. Product ids
 * are random in their last part, so SKUs of different products do not clash; the catalog's unique
 * index is the final check. Staff can still see the SKU; they never have to invent one.
 */
export function skuFor(productId: string, index: number): string {
  const tail = productId.replace(/-/g, "").slice(-8).toUpperCase();
  return `AV${tail}-${String(index + 1).padStart(2, "0")}`;
}

type Ok<T> = { ok: true; value: T };
type Failed = { ok: false; issues: readonly CatalogIssue[] };

/**
 * Makes a product come in the chosen colours and sizes (ADR-042): its axes are colour and/or size,
 * those values are offered, and one variant exists for each combination. Run again with more
 * colours or sizes, it adds what is missing; it never removes anything. Axes are fixed once a
 * product has variants (ADR-024), so a product made without sizes cannot get sizes later.
 */
export async function saveOptions(
  catalog: Catalog,
  ctx: RequestContext,
  input: { productId: string; colorIds: readonly string[]; sizeIds: readonly string[] },
): Promise<Ok<{ created: number }> | Failed> {
  const [color, size] = await Promise.all([findAxis(catalog, ctx, "color"), findAxis(catalog, ctx, "size")]);
  const current = await catalog.variants.list(ctx, { productId: input.productId });
  if (!current.ok) return current;
  let version = current.value.version;

  const wanted = [
    ...(input.colorIds.length && color ? [{ attributeId: color.id, valueIds: [...new Set(input.colorIds)] }] : []),
    ...(input.sizeIds.length && size ? [{ attributeId: size.id, valueIds: [...new Set(input.sizeIds)] }] : []),
  ];
  const existingAxes = current.value.axes.map((a) => a.attributeId);
  const wantedAxes = wanted.map((w) => w.attributeId);
  const sameAxes = existingAxes.length === wantedAxes.length && existingAxes.every((id, i) => id === wantedAxes[i]);

  if (!sameAxes) {
    if (current.value.variants.length > 0) return { ok: false, issues: [{ code: "axes_frozen", path: "axes" }] };
    const set = await catalog.variants.setAxes(ctx, { productId: input.productId, expectedVersion: version, attributeIds: wantedAxes });
    if (!set.ok) return set;
    version = set.value.version;
  }
  for (const axis of wanted) {
    const offered = await catalog.variants.offerValues(ctx, { productId: input.productId, expectedVersion: version, attributeId: axis.attributeId, valueIds: axis.valueIds });
    if (!offered.ok) return offered;
    version = offered.value.version;
  }

  // Every combination of the offered values (a product without colours or sizes has one variant).
  const after = await catalog.variants.list(ctx, { productId: input.productId });
  if (!after.ok) return after;
  const combos = after.value.axes.reduce<string[][]>((acc, axis) => acc.flatMap((prefix) => axis.valueIds.map((v) => [...prefix, v])), [[]]);
  const have = new Set(after.value.variants.map((v) => v.valueIds.join("|")));
  const missing = combos.filter((c) => !have.has(c.join("|")));
  if (missing.length === 0) return { ok: true, value: { created: 0 } };
  const taken = new Set(after.value.variants.map((v) => v.sku));
  let next = after.value.variants.length;
  const inputs = missing.map((values) => {
    let sku = skuFor(input.productId, next++);
    while (taken.has(sku)) sku = skuFor(input.productId, next++);
    taken.add(sku);
    return { sku, values };
  });
  const created = await catalog.variants.create(ctx, { productId: input.productId, variants: inputs });
  return created.ok ? { ok: true, value: { created: inputs.length } } : created;
}

/**
 * A product's names and descriptions typed in its form, laid over what is stored, so web addresses
 * and search texts are kept. An English translation with no name is dropped (the English page goes
 * with it); Persian is always sent, so the catalog can say when it is missing.
 */
export function mergeProductTexts(
  typed: { readonly fa: { name: string; description: string }; readonly en: { name: string; description: string } },
  stored: readonly StoredTranslation[] = [],
): TranslationInput[] {
  return (["fa", "en"] as const).flatMap((locale) => {
    const { name, description } = typed[locale];
    if (locale === "en" && name.trim() === "") return [];
    const before = stored.find((t) => t.locale === locale);
    return [{ ...before, locale, name: name.trim(), description: description.trim() }];
  });
}
