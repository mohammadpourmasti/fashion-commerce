import { sql } from "drizzle-orm";
import { bigint, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
