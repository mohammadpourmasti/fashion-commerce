import { getCatalog } from "../catalog";
import { demoStoreEnabled } from "./demo-enabled";

/**
 * Whether the shop shows the sample catalogue (ADR-036) rather than the real one (ADR-045). The sample
 * shop is for development and the private preview, and only while nothing real is published: as soon
 * as one product is published the real catalogue replaces it, so the owner sees their own products.
 * Production never shows the sample. When the database cannot be read the sample is shown where it is
 * allowed, as before. Server-only.
 */
export async function shopShowsDemo(): Promise<boolean> {
  if (!demoStoreEnabled()) return false;
  try {
    return !(await getCatalog().storefront.hasPublishedProducts());
  } catch {
    return true;
  }
}
