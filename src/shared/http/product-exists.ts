import { createCatalog, type Catalog } from "@/modules/catalog";
import { getProxyPool } from "@/shared/db/proxy-pool";

let catalog: Catalog | undefined;

/**
 * The proxy's product lookup: the catalog's own `storefront.productExists` on the proxy-only pool.
 * Rejects when the database cannot be reached or answers too slowly; the caller decides what that
 * means (503), this function never guesses.
 */
export function productExists(slug: string): Promise<boolean> {
  catalog ??= createCatalog({ pool: getProxyPool() });
  return catalog.storefront.productExists({ slug });
}
