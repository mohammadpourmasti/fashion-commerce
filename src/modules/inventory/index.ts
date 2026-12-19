import type { ModuleDescriptor } from "@/shared/kernel/module";

/**
 * Inventory — public API.
 *
 * One stock ledger across warehouses and boutiques: stock levels, reservations, transfers, adjustments.
 *
 * Other code imports only from "@/modules/inventory". Internals (domain,
 * application services, persistence adapters) live in subfolders and are
 * re-exported here deliberately.
 */
export const inventoryModule = {
  name: "inventory",
  summary: "One stock ledger across warehouses and boutiques: stock levels, reservations, transfers, adjustments.",
  owns: ["location", "stockLevel", "stockMovement", "reservation"],
  dependsOn: ["catalog"],
} as const satisfies ModuleDescriptor;

export { INVENTORY_PERMISSIONS, inventoryAuthorization } from "./domain/permissions";
export { DEFAULT_LOCATION, parseQuantity, STOCK_KINDS, STOCK_MAX, type StockIssue, type StockIssueCode, type StockKind, type StockResult } from "./domain/stock";
export { createInventory, type Inventory, type InventoryOptions } from "./application/stock";
export { holdStock, keepHold, releaseHold, sellHold, type HoldItem } from "./application/holds";
export { availabilityOf, createStorefrontStock, LOW_STOCK_AT, type Availability, type StorefrontStock, type StorefrontStockOptions } from "./application/storefront-stock";
