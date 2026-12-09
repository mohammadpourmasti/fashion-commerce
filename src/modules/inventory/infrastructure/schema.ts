import { integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Drizzle mirror of 0004's stock tables (read side only). The application role may only read
 * them; every change goes through inventory_set_on_hand() (ADR-019, ADR-042). The foreign key to
 * catalog's variants lives in the SQL migration.
 */
export const stockLevels = pgTable(
  "stock_levels",
  {
    variantId: uuid("variant_id").notNull(),
    location: text("location").notNull(),
    onHand: integer("on_hand").notNull(),
    reserved: integer("reserved").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ name: "stock_levels_pkey", columns: [t.variantId, t.location] })],
);

export const stockMovements = pgTable("stock_movements", {
  id: uuid("id").primaryKey(),
  variantId: uuid("variant_id").notNull(),
  location: text("location").notNull(),
  kind: text("kind").notNull(),
  deltaOnHand: integer("delta_on_hand").notNull(),
  onHandAfter: integer("on_hand_after").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  actorUserId: uuid("actor_user_id"),
  note: text("note").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
});
