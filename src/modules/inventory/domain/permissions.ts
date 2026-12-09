import type { AuthorizationCatalog, Permission } from "@/shared/kernel/authorization";

/** Permissions owned by the inventory module (ADR-016, ADR-042). The owner role has them all. */
export const INVENTORY_PERMISSIONS = {
  /** See how many of each variant are in stock. */
  stockRead: "inventory:stock.read",
  /** Record counted stock. Every change is a movement in the ledger. */
  stockManage: "inventory:stock.manage",
} as const satisfies Record<string, Permission>;

export const inventoryAuthorization: AuthorizationCatalog = {
  permissions: [
    { key: INVENTORY_PERMISSIONS.stockRead, description: "See stock levels" },
    { key: INVENTORY_PERMISSIONS.stockManage, description: "Record stock counts and adjustments" },
  ],
  roles: [
    {
      key: "stock_keeper",
      name: "Stock keeper",
      description: "Sees and records stock",
      permissions: Object.values(INVENTORY_PERMISSIONS),
    },
  ],
};
