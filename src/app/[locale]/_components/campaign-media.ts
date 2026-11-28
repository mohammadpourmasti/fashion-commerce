import { existsSync } from "node:fs";
import { join } from "node:path";
import { readRuntimeEnvironment, showsCampaignPlaceholders } from "@/config/app-env";

/**
 * Campaign imagery (ADR-033): brand photography for the storefront shell, kept in
 * `public/images/campaign` and never mixed with future catalogue media. Server-only (reads the
 * file system and the environment); import it from Server Components only.
 *
 * A slot is filled by adding its file (see SLOT_FILES) as `.jpg`, `.jpeg`, `.webp`, `.avif` or `.png` to that folder. Until then
 * the slot renders a placeholder: labelled in development and the private preview, a plain neutral
 * frame in production. The check runs when the page is rendered, so a production build never
 * contains placeholder wording.
 */
export const CAMPAIGN_SLOTS = [
  "hero-1",
  "hero-2",
  "hero-3",
  "women",
  "children",
  "accessories",
  "banner-women",
  "banner-underwear",
  "edit-1",
  "edit-2",
  "edit-3",
  "edit-4",
  "styling-1",
  "styling-2",
  "styling-3",
  "story",
] as const;

export type CampaignSlot = (typeof CAMPAIGN_SLOTS)[number];

/** File name (without extension) of each slot's photograph in `public/images/campaign`. */
const SLOT_FILES: Record<CampaignSlot, string> = {
  "hero-1": "hero-women",
  "hero-2": "hero-kids",
  "hero-3": "hero-accessories",
  women: "collection-women",
  children: "collection-children",
  accessories: "collection-accessories",
  "banner-women": "banner-women",
  "banner-underwear": "banner-underwear",
  "edit-1": "edit-tailored",
  "edit-2": "edit-layers",
  "edit-3": "edit-details",
  "edit-4": "edit-essentials",
  "styling-1": "styling-tailoring",
  "styling-2": "styling-layers",
  "styling-3": "styling-evening",
  story: "story-atelier",
};

/** In order of preference: when several versions of a photo exist, the first one wins (WebP first). */
const EXTENSIONS = ["webp", "avif", "jpg", "jpeg", "png"] as const;

/**
 * Editorial imagery: the four "editorial selection" cards, kept in `public/images/editorial`
 * (separate from the campaign folder, which stays untouched). Resolved exactly like campaign slots.
 */
export const EDITORIAL_SLOTS = ["editorial-women", "editorial-kids", "editorial-accessories", "editorial-underwear"] as const;

export type EditorialSlot = (typeof EDITORIAL_SLOTS)[number];

const EDITORIAL_FILES: Record<EditorialSlot, string> = {
  "editorial-women": "editorial-women",
  "editorial-kids": "editorial-kids",
  "editorial-accessories": "editorial-accessories",
  "editorial-underwear": "editorial-underwear",
};

function isEditorialSlot(slot: string): slot is EditorialSlot {
  return (EDITORIAL_SLOTS as readonly string[]).includes(slot);
}

/** Public URL of the photo for a slot, or null when none has been added yet. */
export function campaignImageSrc(slot: CampaignSlot | EditorialSlot): string | null {
  const directory = isEditorialSlot(slot) ? "editorial" : "campaign";
  const folder = join(process.cwd(), "public", "images", directory);
  const file = isEditorialSlot(slot) ? EDITORIAL_FILES[slot] : SLOT_FILES[slot];
  for (const extension of EXTENSIONS) {
    if (existsSync(join(folder, `${file}.${extension}`))) return `/images/${directory}/${file}.${extension}`;
  }
  return null;
}

/** Whether placeholder labels may be shown in this process (never in production). */
export function placeholderLabelsVisible(): boolean {
  const runtime = readRuntimeEnvironment(process.env.NODE_ENV, process.env.APP_ENV);
  return runtime !== null && showsCampaignPlaceholders(runtime.nodeEnv, runtime.appEnv);
}
