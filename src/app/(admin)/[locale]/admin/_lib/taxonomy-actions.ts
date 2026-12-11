"use server";

import { collectionCategoryKey, collections } from "@/app/[locale]/_components/categories";
import { ensureAxis, findAxis, getCatalog, keyFromName, mergeNames, moveOne, type AxisKindChoice } from "@/composition/catalog";

import { runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to the store's structure: categories, brands, colours and sizes (ADR-041). Each action
 * only reads its form and calls the catalog through runChange, which checks the request and the
 * session; the catalog service checks the permission and validates. Every export here is a public
 * endpoint, so each one takes only a form.
 */

const typedNames = (form: FormData) => ({ fa: text(form, "nameFa"), en: text(form, "nameEn") });
const keyName = (form: FormData) => text(form, "nameEn") || text(form, "nameFa");
const axisKind = (form: FormData): AxisKindChoice => (text(form, "kind") === "color" ? "color" : "size");
/** A top-level category may be one of the store's four collections; it then takes that collection's fixed key (ADR-045). */
const collectionKey = (form: FormData): string | null => {
  const slug = collections.find((c) => c.slug === text(form, "collection"))?.slug;
  return slug && !text(form, "parentId") ? collectionCategoryKey(slug) : null;
};
const restoring = (form: FormData) => text(form, "to") === "active";
const statusDone = (form: FormData): "restoredDone" | "archivedDone" => (restoring(form) ? "restoredDone" : "archivedDone");

export async function createCategoryAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getCatalog().categories.create(ctx, { key: collectionKey(form) ?? keyFromName("category", keyName(form)), parentId: text(form, "parentId") || null, translations: mergeNames(typedNames(form)) }),
    (dict) => dict.admin.taxonomy.added,
  );
}

export async function renameCategoryAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const catalog = getCatalog();
      const id = text(form, "id");
      const stored = (await catalog.categories.tree(ctx)).find((c) => c.id === id);
      return catalog.categories.update(ctx, { categoryId: id, translations: mergeNames(typedNames(form), stored?.translations) });
    },
    (dict) => dict.admin.taxonomy.saved,
  );
}

export async function setCategoryStatusAction(form: FormData): Promise<ChangeState> {
  const input = { categoryId: text(form, "id") };
  return runChange(
    form,
    (ctx) => (restoring(form) ? getCatalog().categories.restore(ctx, input) : getCatalog().categories.archive(ctx, input)),
    (dict) => dict.admin.taxonomy[statusDone(form)],
  );
}

/** Moves a category one place among the categories that share its parent. */
export async function moveCategoryAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const catalog = getCatalog();
      const id = text(form, "id");
      const tree = await catalog.categories.tree(ctx);
      const category = tree.find((c) => c.id === id);
      if (!category) return { ok: false, issues: [{ code: "not_found", path: "id" }] };
      const siblings = tree.filter((c) => c.parentId === category.parentId).sort((a, b) => a.position - b.position);
      const order = moveOne(siblings, siblings.indexOf(category), text(form, "direction")).map((c) => c.id);
      return catalog.categories.reorder(ctx, { parentId: category.parentId, orderedIds: order });
    },
    (dict) => dict.admin.taxonomy.moved,
  );
}

export async function createBrandAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getCatalog().brands.create(ctx, { key: keyFromName("brand", keyName(form)), translations: mergeNames(typedNames(form)) }),
    (dict) => dict.admin.taxonomy.added,
  );
}

export async function renameBrandAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const catalog = getCatalog();
      const id = text(form, "id");
      const stored = (await catalog.brands.list(ctx)).find((b) => b.id === id);
      return catalog.brands.update(ctx, { brandId: id, translations: mergeNames(typedNames(form), stored?.translations) });
    },
    (dict) => dict.admin.taxonomy.saved,
  );
}

export async function setBrandStatusAction(form: FormData): Promise<ChangeState> {
  const input = { brandId: text(form, "id") };
  return runChange(
    form,
    (ctx) => (restoring(form) ? getCatalog().brands.restore(ctx, input) : getCatalog().brands.archive(ctx, input)),
    (dict) => dict.admin.taxonomy[statusDone(form)],
  );
}

export async function addAxisValueAction(form: FormData): Promise<ChangeState> {
  const kind = axisKind(form);
  return runChange(
    form,
    async (ctx, dict) => {
      const catalog = getCatalog();
      const axis = await ensureAxis(catalog, ctx, kind, kind === "color" ? dict.admin.taxonomy.colors.listName : dict.admin.taxonomy.sizes.listName);
      if (!axis.ok) return axis;
      return catalog.attributes.createValue(ctx, {
        attributeId: axis.attributeId,
        key: keyFromName("value", keyName(form)),
        translations: mergeNames(typedNames(form)),
        swatchHex: kind === "color" ? text(form, "swatch") || null : null,
      });
    },
    (dict) => dict.admin.taxonomy.added,
  );
}

export async function updateAxisValueAction(form: FormData): Promise<ChangeState> {
  const kind = axisKind(form);
  return runChange(
    form,
    (ctx) =>
      getCatalog().attributes.updateValue(ctx, {
        valueId: text(form, "id"),
        translations: mergeNames(typedNames(form)),
        ...(kind === "color" ? { swatchHex: text(form, "swatch") || null } : {}),
      }),
    (dict) => dict.admin.taxonomy.saved,
  );
}

export async function setAxisValueStatusAction(form: FormData): Promise<ChangeState> {
  const input = { valueId: text(form, "id") };
  return runChange(
    form,
    (ctx) => (restoring(form) ? getCatalog().attributes.restoreValue(ctx, input) : getCatalog().attributes.archiveValue(ctx, input)),
    (dict) => dict.admin.taxonomy[statusDone(form)],
  );
}

/** Moves a colour or size one place in the order shoppers see. */
export async function moveAxisValueAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const catalog = getCatalog();
      const axis = await findAxis(catalog, ctx, axisKind(form));
      if (!axis) return { ok: false, issues: [{ code: "not_found", path: "kind" }] };
      const values = [...axis.values].sort((a, b) => a.position - b.position);
      const index = values.findIndex((v) => v.id === text(form, "id"));
      if (index < 0) return { ok: false, issues: [{ code: "not_found", path: "id" }] };
      return catalog.attributes.reorderValues(ctx, { attributeId: axis.id, orderedIds: moveOne(values, index, text(form, "direction")).map((v) => v.id) });
    },
    (dict) => dict.admin.taxonomy.moved,
  );
}
