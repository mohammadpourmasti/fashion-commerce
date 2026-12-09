import { bigint, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
