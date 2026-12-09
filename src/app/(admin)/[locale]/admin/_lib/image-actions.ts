"use server";

import { getCatalog, moveOne } from "@/composition/catalog";
import type { ProductImageInput, ProductImageView } from "@/modules/catalog";

import { runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to a product's pictures (ADR-043). The picture itself is uploaded by the Route Handler
 * at /api/admin/media; these actions only arrange what is already uploaded. Each one reads the
 * product's current set, changes it and saves the whole set under the version it just read, so
 * several pictures added one after another never clash. Every export is a public endpoint and
 * takes only a form.
 */

const asInput = (image: ProductImageView): ProductImageInput => ({ assetId: image.assetId, view: image.view, colorValueId: image.colorValueId, alt: image.alt });

async function change(ctx: Parameters<Parameters<typeof runChange>[1]>[0], productId: string, edit: (images: readonly ProductImageView[]) => readonly ProductImageInput[] | null) {
  const catalog = getCatalog();
  const current = await catalog.media.listImages(ctx, { productId });
  if (!current.ok) return current;
  const next = edit(current.value.images);
  if (next === null) return { ok: false as const, issues: [{ code: "not_found", path: "id" }] };
  return catalog.media.setProductImages(ctx, { productId, expectedVersion: current.value.version, images: next });
}

/** Adds an uploaded picture at the end. It is the "front" picture unless the product has one already. */
export async function attachImageAction(form: FormData): Promise<ChangeState> {
  const assetId = text(form, "assetId");
  return runChange(
    form,
    (ctx) =>
      change(ctx, text(form, "productId"), (images) => {
        if (images.some((i) => i.assetId === assetId)) return images.map(asInput); // already attached: nothing to add
        const hasFront = images.some((i) => i.view === "front" && i.colorValueId === null);
        return [...images.map(asInput), { assetId, view: hasFront ? "gallery" : "front", colorValueId: null, alt: [] }];
      }),
    (dict) => dict.admin.images.attached,
  );
}

/** What a picture shows, which colour it belongs to, and its descriptions. */
export async function updateImageAction(form: FormData): Promise<ChangeState> {
  const id = text(form, "id");
  const alt = (["fa", "en"] as const).flatMap((locale) => {
    const value = text(form, locale === "fa" ? "altFa" : "altEn");
    return value === "" ? [] : [{ locale, text: value }];
  });
  return runChange(
    form,
    (ctx) =>
      change(ctx, text(form, "productId"), (images) =>
        images.some((i) => i.id === id) ? images.map((i) => (i.id === id ? { assetId: i.assetId, view: text(form, "view"), colorValueId: text(form, "colorValueId") || null, alt } : asInput(i))) : null,
      ),
    (dict) => dict.admin.images.saved,
  );
}

/** Moves a picture one place; the first one is the one shoppers see first. */
export async function moveImageAction(form: FormData): Promise<ChangeState> {
  const id = text(form, "id");
  return runChange(
    form,
    (ctx) =>
      change(ctx, text(form, "productId"), (images) => {
        const index = images.findIndex((i) => i.id === id);
        return index < 0 ? null : moveOne(images, index, text(form, "direction")).map(asInput);
      }),
    (dict) => dict.admin.images.moved,
  );
}

/** Takes a picture off the product. The file stays stored: another product may use it. */
export async function removeImageAction(form: FormData): Promise<ChangeState> {
  const id = text(form, "id");
  return runChange(
    form,
    (ctx) => change(ctx, text(form, "productId"), (images) => (images.some((i) => i.id === id) ? images.filter((i) => i.id !== id).map(asInput) : null)),
    (dict) => dict.admin.images.removed,
  );
}
