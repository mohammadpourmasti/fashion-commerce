import { join } from "node:path";

import { getServerEnv } from "@/config/env";
import { createDiscounts, createOrders, createPaymentSettings, createPhoneVerification, createPricing, createStorefrontPrices, type Discounts, type Orders, type PaymentSettingsService, type PhoneVerification, type Pricing, type StorefrontPrices } from "@/modules/commerce";
import { createCustomers, type Customers } from "@/modules/customers";
import { createInventory, createStorefrontStock, type Inventory, type StorefrontStock } from "@/modules/inventory";
import { getPool } from "@/shared/db/client";
import { createLocalStorage } from "@/shared/storage/local-storage";
import type { StoragePort } from "@/shared/storage/storage";

import { shopAudit } from "./audit";
import { getSms } from "./sms";

/** Process-wide price and stock services for the Command Center (ADR-042). Server-only; the pool is created on first use. */
const globalForStore = globalThis as typeof globalThis & { __fashionCommercePricing?: Pricing; __fashionCommerceInventory?: Inventory; __fashionCommerceDiscounts?: Discounts; __fashionCommerceShopPrices?: StorefrontPrices; __fashionCommerceShopStock?: StorefrontStock; __fashionCommerceOrders?: Orders; __fashionCommercePayment?: PaymentSettingsService; __fashionCommercePhone?: PhoneVerification; __fashionCommerceCustomers?: Customers };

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

/** Card-to-card orders and the card they are paid to (ADR-048), for the panel and the shop. */
export function getOrders(): Orders {
  globalForStore.__fashionCommerceOrders ??= createOrders({ pool: getPool(), audit: shopAudit, onPaymentReported: tellOwner });
  return globalForStore.__fashionCommerceOrders;
}

export function getPaymentSettings(): PaymentSettingsService {
  globalForStore.__fashionCommercePayment ??= createPaymentSettings({ pool: getPool(), audit: shopAudit, smsConfigured: getSms() !== null });
  return globalForStore.__fashionCommercePayment;
}

/** Confirming a shopper's mobile number with an SMS code (ADR-049). */
export function getPhoneVerification(): PhoneVerification {
  globalForStore.__fashionCommercePhone ??= createPhoneVerification({ pool: getPool(), sms: getSms() });
  return globalForStore.__fashionCommercePhone;
}

/** Shoppers who sign in with a texted code, and their sessions (ADR-050). */
export function getCustomers(): Customers {
  globalForStore.__fashionCommerceCustomers ??= createCustomers({ pool: getPool() });
  return globalForStore.__fashionCommerceCustomers;
}

const RIAL_PER_TOMAN = 10;

/** Texts the owner's number, when there is one and an SMS service, that a payment waits to be checked. */
async function tellOwner(order: { number: number; totalMinor: number }): Promise<void> {
  const sms = getSms();
  const to = sms ? await getPaymentSettings().notifyTarget() : "";
  if (!sms || !to) return;
  await sms.send({ to, template: "order", tokens: [String(order.number), String(Math.round(order.totalMinor / RIAL_PER_TOMAN))] });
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
