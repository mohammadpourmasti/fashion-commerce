import { createCatalog, type Catalog } from "@/modules/catalog";
import { getPool } from "@/shared/db/client";

/**
 * Process-wide catalog for storefront Server Components. The pool is created lazily on the first
 * call (never at import time), so a missing DATABASE_URL only fails when a page actually reads
 * the catalog, and callers handle that. Server-only: import from Server Components only.
 */
const globalForCatalog = globalThis as typeof globalThis & { __fashionCommerceCatalog?: Catalog };

export function getCatalog(): Catalog {
  globalForCatalog.__fashionCommerceCatalog ??= createCatalog({ pool: getPool() });
  return globalForCatalog.__fashionCommerceCatalog;
}
