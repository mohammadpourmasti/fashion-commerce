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
  /** See orders, with the shopper's name, mobile number and address. */
  ordersRead: "commerce:orders.read",
  /** Confirm a payment, cancel an order, mark it as sent. */
  ordersManage: "commerce:orders.manage",
  /** Set the card shoppers pay to, the shipping fee, and whether ordering is open. */
  paymentsManage: "commerce:payments.manage",
} as const satisfies Record<string, Permission>;

export const commerceAuthorization: AuthorizationCatalog = {
  permissions: [
    { key: COMMERCE_PERMISSIONS.pricesRead, description: "See prices" },
    { key: COMMERCE_PERMISSIONS.pricesManage, description: "Set and change prices" },
    { key: COMMERCE_PERMISSIONS.discountsRead, description: "See discounts" },
    { key: COMMERCE_PERMISSIONS.discountsManage, description: "Make and change discounts" },
    { key: COMMERCE_PERMISSIONS.ordersRead, description: "See orders" },
    { key: COMMERCE_PERMISSIONS.ordersManage, description: "Confirm, cancel and ship orders" },
    { key: COMMERCE_PERMISSIONS.paymentsManage, description: "Set the payment card and shipping fee" },
  ],
  roles: [
    {
      key: "pricing_manager",
      name: "Pricing manager",
      description: "Sees and sets prices and discounts",
      permissions: [COMMERCE_PERMISSIONS.pricesRead, COMMERCE_PERMISSIONS.pricesManage, COMMERCE_PERMISSIONS.discountsRead, COMMERCE_PERMISSIONS.discountsManage],
    },
    {
      key: "order_manager",
      name: "Order manager",
      description: "Sees orders, confirms payments and marks orders as sent",
      permissions: [COMMERCE_PERMISSIONS.ordersRead, COMMERCE_PERMISSIONS.ordersManage],
    },
  ],
};
