import { join } from "node:path";

import { getServerEnv } from "@/config/env";
import { createDiscounts, createPricing, createStorefrontPrices, type Discounts, type Pricing, type StorefrontPrices } from "@/modules/commerce";
import { createInventory, createStorefrontStock, type Inventory, type StorefrontStock } from "@/modules/inventory";
import { getPool } from "@/shared/db/client";
import { createLocalStorage } from "@/shared/storage/local-storage";
import type { StoragePort } from "@/shared/storage/storage";

import { shopAudit } from "./audit";

/** Process-wide price and stock services for the Command Center (ADR-042). Server-only; the pool is created on first use. */
const globalForStore = globalThis as typeof globalThis & { __fashionCommercePricing?: Pricing; __fashionCommerceInventory?: Inventory; __fashionCommerceDiscounts?: Discounts; __fashionCommerceShopPrices?: StorefrontPrices; __fashionCommerceShopStock?: StorefrontStock };

export function getPricing(): Pricing {
  globalForStore.__fashionCommercePricing ??= createPricing({ pool: getPool(), audit: shopAudit });
  return globalForStore.__fashionCommercePricing;
}

export function getInventory(): Inventory {
  globalForStore.__fashionCommerceInventory ??= createInventory({ pool: getPool(), audit: shopAudit });
  return globalForStore.__fashionCommerceInventory;
}

export function getDiscounts(): Discounts {
  globalForStore.__fashionCommerceDiscounts ??= createDiscounts({ pool: getPool(), audit: shopAudit });
  return globalForStore.__fashionCommerceDiscounts;
}

/** The public prices and stock wording of the shop (ADR-045). Server-only. */
export function getShopPrices(): StorefrontPrices {
  globalForStore.__fashionCommerceShopPrices ??= createStorefrontPrices({ pool: getPool() });
  return globalForStore.__fashionCommerceShopPrices;
}

export function getShopStock(): StorefrontStock {
  globalForStore.__fashionCommerceShopStock ??= createStorefrontStock({ pool: getPool() });
  return globalForStore.__fashionCommerceShopStock;
}

const globalForStorage = globalThis as typeof globalThis & { __fashionCommerceStorage?: StoragePort };

/** Where uploaded images are kept: MEDIA_DIR, or ./storage/media (ADR-043). Server-only. */
export function getStorage(): StoragePort {
  globalForStorage.__fashionCommerceStorage ??= createLocalStorage(getServerEnv().MEDIA_DIR ?? join(process.cwd(), "storage", "media"));
  return globalForStorage.__fashionCommerceStorage;
}
