import { createPricing, type Pricing } from "@/modules/commerce";
import { createInventory, type Inventory } from "@/modules/inventory";
import { getPool } from "@/shared/db/client";

/** Process-wide price and stock services for the Command Center (ADR-042). Server-only; the pool is created on first use. */
const globalForStore = globalThis as typeof globalThis & { __fashionCommercePricing?: Pricing; __fashionCommerceInventory?: Inventory };

export function getPricing(): Pricing {
  globalForStore.__fashionCommercePricing ??= createPricing({ pool: getPool() });
  return globalForStore.__fashionCommercePricing;
}

export function getInventory(): Inventory {
  globalForStore.__fashionCommerceInventory ??= createInventory({ pool: getPool() });
  return globalForStore.__fashionCommerceInventory;
}
