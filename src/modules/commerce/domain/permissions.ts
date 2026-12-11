import type { AuthorizationCatalog, Permission } from "@/shared/kernel/authorization";

/** Permissions owned by the commerce module (ADR-016, ADR-042). The owner role has them all. */
export const COMMERCE_PERMISSIONS = {
  /** See variant prices in the Command Center. Shoppers see published prices without a permission. */
  pricesRead: "commerce:prices.read",
  /** Set and change variant prices. */
  pricesManage: "commerce:prices.manage",
  /** See discounts and their codes. */
  discountsRead: "commerce:discounts.read",
  /** Make, change, pause and resume discounts. */
  discountsManage: "commerce:discounts.manage",
} as const satisfies Record<string, Permission>;

export const commerceAuthorization: AuthorizationCatalog = {
  permissions: [
    { key: COMMERCE_PERMISSIONS.pricesRead, description: "See prices" },
    { key: COMMERCE_PERMISSIONS.pricesManage, description: "Set and change prices" },
    { key: COMMERCE_PERMISSIONS.discountsRead, description: "See discounts" },
    { key: COMMERCE_PERMISSIONS.discountsManage, description: "Make and change discounts" },
  ],
  roles: [
    {
      key: "pricing_manager",
      name: "Pricing manager",
      description: "Sees and sets prices and discounts",
      permissions: Object.values(COMMERCE_PERMISSIONS),
    },
  ],
};
