import { eq } from "drizzle-orm";

import type { Tx } from "@/shared/db/transaction";

import { productTranslations, variants } from "../infrastructure/schema";

/** Long enough to recognise a product by; a log record is limited in size. */
const NAME_MAX = 120;

// By code point: half an emoji is not text the database accepts, and the change would fail with its record.
const shortened = (name: string): string => Array.from(name).slice(0, NAME_MAX).join("");

/**
 * What a product or a combination was called at the time of a change, for the activity log: ids
 * mean nothing to a reader, and a later rename must not rewrite history. It reads inside the
 * transaction that makes the change and checks no permission, so it is for that record only.
 */
export async function describeForLog(tx: Tx, subject: { readonly type: string; readonly id: string }): Promise<Record<string, string>> {
  let productId = subject.type === "product" ? subject.id : null;
  const label: Record<string, string> = {};
  if (subject.type === "variant") {
    const [variant] = await tx.db.select({ productId: variants.productId, sku: variants.sku }).from(variants).where(eq(variants.id, subject.id)).limit(1);
    if (!variant) return label;
    productId = variant.productId;
    label.sku = variant.sku;
  }
  if (!productId) return label;
  const names = await tx.db.select({ locale: productTranslations.locale, name: productTranslations.name }).from(productTranslations).where(eq(productTranslations.productId, productId));
  for (const { locale, name } of names) {
    if (locale === "fa") label.nameFa = shortened(name);
    if (locale === "en") label.nameEn = shortened(name);
  }
  return label;
}
