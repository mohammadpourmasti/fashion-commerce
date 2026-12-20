import { createHash, randomBytes } from "node:crypto";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction } from "@/shared/db/transaction";

import { customers, customerSessions } from "../infrastructure/schema";

/** A signed-in shopper stays signed in this long. There is no renewal: after 30 days they ask for a code again. */
export const CUSTOMER_SESSION_DAYS = 30;
/** Open sessions per customer; the oldest stop working beyond this, so a leaked number cannot pile them up. */
export const CUSTOMER_SESSIONS_MAX = 5;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const PHONE = /^09\d{9}$/;
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export interface CustomersOptions {
  readonly pool: Pool;
  readonly now?: () => Date;
}

export interface SignedInCustomer {
  readonly id: string;
  readonly phone: string;
}

export interface CustomerSession {
  readonly token: string;
  readonly expiresAt: Date;
}

/**
 * Shoppers and their sessions (ADR-050). This module trusts that the number it is given was proved
 * with a texted code; proving it is the caller's job. It never learns about orders or SMS.
 */
export function createCustomers({ pool, now = () => new Date() }: CustomersOptions) {
  return {
    /** Opens a session for a number that was just proved, creating the customer on first sign-in. The token is returned once. */
    async startSession(phone: string): Promise<CustomerSession> {
      if (!PHONE.test(phone)) throw new Error("invalid phone");
      const at = now();
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(at.getTime() + CUSTOMER_SESSION_DAYS * 86_400_000);
      await runInTransaction(pool, async (tx) => {
        const [customer] = await tx.db
          .insert(customers)
          .values({ phone, lastLoginAt: at, createdAt: at })
          .onConflictDoUpdate({ target: customers.phone, set: { lastLoginAt: at } })
          .returning({ id: customers.id });
        if (!customer) throw new Error("customer upsert returned no row");
        await tx.db.insert(customerSessions).values({ customerId: customer.id, tokenHash: hashOf(token), createdAt: at, expiresAt });
        // Keep only the newest sessions.
        await tx.db.execute(sql`
          UPDATE customer_sessions SET revoked_at = ${at}
          WHERE customer_id = ${customer.id} AND revoked_at IS NULL
            AND id NOT IN (
              SELECT id FROM customer_sessions
              WHERE customer_id = ${customer.id} AND revoked_at IS NULL AND expires_at > ${at}
              ORDER BY created_at DESC, id DESC LIMIT ${CUSTOMER_SESSIONS_MAX})`);
      });
      return { token, expiresAt };
    },

    /** Who this token belongs to, or null for anything not currently valid. */
    async resolve(token: string): Promise<SignedInCustomer | null> {
      if (!TOKEN.test(token)) return null;
      const at = now();
      return runInTransaction(pool, async (tx) => {
        const [row] = await tx.db
          .select({ id: customers.id, phone: customers.phone })
          .from(customerSessions)
          .innerJoin(customers, eq(customers.id, customerSessions.customerId))
          .where(and(eq(customerSessions.tokenHash, hashOf(token)), isNull(customerSessions.revokedAt), gt(customerSessions.expiresAt, at)));
        return row ?? null;
      });
    },

    /** Signs this browser out. Idempotent. */
    async endSession(token: string): Promise<void> {
      if (!TOKEN.test(token)) return;
      await runInTransaction(pool, (tx) =>
        tx.db.update(customerSessions).set({ revokedAt: now() }).where(and(eq(customerSessions.tokenHash, hashOf(token)), isNull(customerSessions.revokedAt))),
      );
    },
  };
}

export type Customers = ReturnType<typeof createCustomers>;
