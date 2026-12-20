import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Drizzle mirror of 0008's customers and customer_sessions. drizzle/0008_customers is the source of truth.
// Keep this file free of `@/` imports: drizzle-kit loads it outside Next.js.

const tz = (name: string) => timestamp(name, { withTimezone: true });

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  phone: text("phone").notNull(),
  createdAt: tz("created_at").notNull().defaultNow(),
  lastLoginAt: tz("last_login_at").notNull().defaultNow(),
});

export const customerSessions = pgTable("customer_sessions", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "restrict" }),
  tokenHash: text("token_hash").notNull(),
  createdAt: tz("created_at").notNull().defaultNow(),
  expiresAt: tz("expires_at").notNull(),
  revokedAt: tz("revoked_at"),
});
