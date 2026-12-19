import { sql } from "drizzle-orm";
import { bigint, boolean, integer, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Drizzle mirror of 0004's variant_prices. The foreign key to catalog's variants lives in the SQL migration. */
export const variantPrices = pgTable(
  "variant_prices",
  {
    variantId: uuid("variant_id").notNull(),
    currency: text("currency").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    compareAtMinor: bigint("compare_at_minor", { mode: "number" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ name: "variant_prices_pkey", columns: [t.variantId, t.currency] })],
);

/** Drizzle mirror of 0005's discounts. Constraints and foreign keys live in the SQL migration. */
export const discounts = pgTable("discounts", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  name: text("name").notNull(),
  code: text("code"),
  kind: text("kind").notNull(),
  value: bigint("value", { mode: "number" }).notNull(),
  scope: text("scope").notNull(),
  categoryId: uuid("category_id"),
  productId: uuid("product_id"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  status: text("status").notNull().default("active"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

/** Drizzle mirror of 0006's payment_settings: one row. */
export const paymentSettings = pgTable("payment_settings", {
  id: boolean("id").primaryKey().default(true),
  cardNumber: text("card_number").notNull(),
  holderName: text("holder_name").notNull(),
  bankName: text("bank_name").notNull().default(""),
  shippingMinor: bigint("shipping_minor", { mode: "number" }).notNull(),
  contact: text("contact").notNull().default(""),
  notifyPhone: text("notify_phone").notNull().default(""),
  verifyPhone: boolean("verify_phone").notNull().default(false),
  enabled: boolean("enabled").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

/** Drizzle mirror of 0007's phone_codes: SMS codes that confirm a shopper's mobile number. */
export const phoneCodes = pgTable("phone_codes", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: smallint("attempts").notNull().default(0),
  ticketHash: text("ticket_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

/** Drizzle mirror of 0006's orders. Constraints live in the SQL migration. */
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  number: bigint("number", { mode: "number" }).generatedAlwaysAsIdentity(),
  tokenHash: text("token_hash").notNull(),
  status: text("status").notNull().default("awaiting_payment"),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  city: text("city").notNull(),
  address: text("address").notNull(),
  postalCode: text("postal_code").notNull(),
  note: text("note").notNull().default(""),
  subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
  shippingMinor: bigint("shipping_minor", { mode: "number" }).notNull(),
  totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
  paymentReference: text("payment_reference").notNull().default(""),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

/** Drizzle mirror of 0006's order_lines. The foreign key to catalog's variants lives in the SQL migration. */
export const orderLines = pgTable(
  "order_lines",
  {
    orderId: uuid("order_id").notNull(),
    line: smallint("line").notNull(),
    variantId: uuid("variant_id").notNull(),
    sku: text("sku").notNull(),
    nameFa: text("name_fa").notNull(),
    nameEn: text("name_en").notNull(),
    optionsFa: text("options_fa").notNull().default(""),
    optionsEn: text("options_en").notNull().default(""),
    quantity: integer("quantity").notNull(),
    unitMinor: bigint("unit_minor", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ name: "order_lines_pkey", columns: [t.orderId, t.line] })],
);
