import type { AuthorizationCatalog, Permission } from "@/shared/kernel/authorization";

/** Permissions owned by the commerce module (ADR-016, ADR-042). The owner role has them all. */
export const COMMERCE_PERMISSIONS = {
  /** See variant prices in the Command Center. Shoppers see published prices without a permission. */
  pricesRead: "commerce:prices.read",
  /** Set and change variant prices. */
  pricesManage: "commerce:prices.manage",
} as const satisfies Record<string, Permission>;

export const commerceAuthorization: AuthorizationCatalog = {
  permissions: [
    { key: COMMERCE_PERMISSIONS.pricesRead, description: "See prices" },
    { key: COMMERCE_PERMISSIONS.pricesManage, description: "Set and change prices" },
  ],
  roles: [
    {
      key: "pricing_manager",
      name: "Pricing manager",
      description: "Sees and sets prices",
      permissions: Object.values(COMMERCE_PERMISSIONS),
    },
  ],
};
