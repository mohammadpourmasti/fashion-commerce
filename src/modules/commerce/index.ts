import type { ModuleDescriptor } from "@/shared/kernel/module";

/**
 * Commerce — public API.
 *
 * Cart, checkout, orders, returns and multi-currency price lists. Orchestrates inventory, payments and shipping.
 *
 * Other code imports only from "@/modules/commerce". Internals (domain,
 * application services, persistence adapters) live in subfolders and are
 * re-exported here deliberately.
 */
export const commerceModule = {
  name: "commerce",
  summary: "Cart, checkout, orders, returns and multi-currency price lists. Orchestrates inventory, payments and shipping.",
  owns: ["cart", "order", "orderLine", "return", "priceList"],
  dependsOn: ["catalog", "inventory", "customers", "payments", "shipping"],
} as const satisfies ModuleDescriptor;

export * from "./domain/demo-catalog";
export * from "./domain/demo-cart";
export * from "./domain/demo-search";
export * from "./domain/demo-checkout";

export { COMMERCE_PERMISSIONS, commerceAuthorization } from "./domain/permissions";
export { checkPrice, parseToman, PRICE_MAX_MINOR, STORE_CURRENCY, type PriceIssue, type PriceIssueCode, type PriceResult, type VariantPrice } from "./domain/pricing";
export { createPricing, type Pricing, type PricingOptions } from "./application/pricing";
export { createStorefrontPrices, type PriceQuote, type PriceRequest, type StorefrontPrices, type StorefrontPricesOptions } from "./application/storefront-prices";
export {
  bestDiscount,
  checkDiscount,
  DISCOUNT_NAME_MAX,
  DISCOUNT_PERCENT_MAX,
  discountedPrice,
  discountState,
  normalizeCode,
  parsePercent,
  type DiscountIssue,
  type DiscountIssueCode,
  type DiscountKind,
  type DiscountResult,
  type DiscountRule,
  type DiscountScope,
  type DiscountState,
  type DiscountStatus,
} from "./domain/discounts";
export { HOLD_MINUTES, latinDigits, LINE_QUANTITY_MAX, ORDER_LINES_MAX, ORDER_STATUSES, type CustomerInput, type OrderIssue, type OrderIssueCode, type OrderResult, type OrderState, type OrderStatus } from "./domain/orders";
export { normalizePhone } from "./domain/orders";
export { createOrders, ORDER_LIST_MAX, type MyOrderSummary, type OrderLine, type OrderLineInput, type Orders, type OrdersOptions, type OrderSummary, type PlaceOrderInput, type ShopperOrder, type StaffOrder } from "./application/orders";
export { createPhoneVerification, type PhoneVerification } from "./application/phone-verification";
export { createPaymentSettings, type PaymentSettings, type PaymentSettingsInput, type PaymentSettingsOptions, type PaymentSettingsService } from "./application/payment-settings";
export { dayAfter, formatStoreDay, parseStoreDay } from "./domain/store-date";
export { createDiscounts, DISCOUNT_LIST_MAX, type Discount, type DiscountInput, type Discounts, type DiscountsOptions } from "./application/discounts";
