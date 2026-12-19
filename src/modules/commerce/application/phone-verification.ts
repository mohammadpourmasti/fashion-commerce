import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import { and, count, desc, eq, gt, gte, isNull, isNotNull, sql } from "drizzle-orm";
import type { Pool } from "pg";

import { runInTransaction, type Tx } from "@/shared/db/transaction";
import type { SmsPort } from "@/shared/sms/sms";

import { latinDigits, normalizePhone, orderRefused, type OrderResult } from "../domain/orders";
import { phoneCodes } from "../infrastructure/schema";

/*
 * Confirming a shopper's mobile number with an SMS code (ADR-049). A code lives 10 minutes and
 * allows 5 tries. The right code is exchanged for a ticket that places one order for that number.
 */

export const CODE_MINUTES = 10;
export const TICKET_MINUTES = 30;
export const CODE_TRIES = 5;
/** Codes one number may ask for per hour, and codes the whole shop may send per hour (the SMS bill). */
export const CODES_PER_PHONE_HOUR = 5;
export const CODES_PER_HOUR = 200;

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const lockPhone = (tx: Tx, phone: string) => tx.db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`code:${phone}`}, 0))`);

export interface PhoneVerificationOptions {
  readonly pool: Pool;
  /** Null when no SMS service is set up: no code can be sent. */
  readonly sms: SmsPort | null;
  readonly now?: () => Date;
}

/**
 * Uses the ticket for this number, once. Run inside the transaction that places the order, as the
 * last step that can refuse, so a refused order leaves the ticket usable.
 */
export async function consumeTicket(tx: Tx, phone: string, ticket: string, at: Date): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) return false;
  const [row] = await tx.db
    .select({ id: phoneCodes.id })
    .from(phoneCodes)
    .where(and(eq(phoneCodes.ticketHash, sha256(ticket)), eq(phoneCodes.phone, phone), isNotNull(phoneCodes.verifiedAt), isNull(phoneCodes.usedAt), gt(phoneCodes.expiresAt, at)))
    .for("update");
  if (!row) return false;
  await tx.db.update(phoneCodes).set({ usedAt: at }).where(eq(phoneCodes.id, row.id));
  return true;
}

export function createPhoneVerification({ pool, sms, now = () => new Date() }: PhoneVerificationOptions) {
  return {
    /** Whether a code can be sent at all. */
    available: sms !== null,

    /** Sends a code to the number. */
    async request(typedPhone: string): Promise<OrderResult<null>> {
      const phone = normalizePhone(typedPhone);
      if (!phone) return orderRefused("invalid_phone", "phone");
      if (!sms) return orderRefused("sms_unavailable");
      const at = now();
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const id = crypto.randomUUID();
      const refused = await runInTransaction(pool, async (tx) => {
        await lockPhone(tx, phone);
        const [recent] = await tx.db.select({ n: count() }).from(phoneCodes).where(and(eq(phoneCodes.phone, phone), gte(phoneCodes.createdAt, new Date(at.getTime() - 60_000))));
        if ((recent?.n ?? 0) > 0) return "code_wait" as const;
        const hour = new Date(at.getTime() - 3_600_000);
        const [lately] = await tx.db.select({ n: count() }).from(phoneCodes).where(and(eq(phoneCodes.phone, phone), gte(phoneCodes.createdAt, hour)));
        if ((lately?.n ?? 0) >= CODES_PER_PHONE_HOUR) return "too_many_codes" as const;
        const [all] = await tx.db.select({ n: count() }).from(phoneCodes).where(gte(phoneCodes.createdAt, hour));
        if ((all?.n ?? 0) >= CODES_PER_HOUR) return "sms_busy" as const;
        await tx.db.insert(phoneCodes).values({ id, phone, codeHash: sha256(`${id}:${code}`), createdAt: at, expiresAt: new Date(at.getTime() + CODE_MINUTES * 60_000) });
        return null;
      });
      if (refused) return orderRefused(refused);
      try {
        await sms.send({ to: phone, template: "otp", tokens: [code] });
      } catch (error) {
        // Void the code: it never reached the shopper. It still counts toward the limits above.
        await runInTransaction(pool, (tx) => tx.db.update(phoneCodes).set({ expiresAt: at }).where(eq(phoneCodes.id, id)));
        console.error("[sms] a code could not be sent:", error instanceof Error ? error.name : "unknown error");
        return orderRefused("sms_failed");
      }
      return { ok: true, value: null };
    },

    /** Exchanges the right code for a ticket that places one order for this number. */
    async verify(typedPhone: string, typedCode: string): Promise<OrderResult<{ ticket: string }>> {
      const phone = normalizePhone(typedPhone);
      if (!phone) return orderRefused("invalid_phone", "phone");
      const code = latinDigits(typedCode).replace(/\s/g, "");
      if (!/^\d{6}$/.test(code)) return orderRefused("wrong_code", "code");
      const at = now();
      return runInTransaction(pool, async (tx): Promise<OrderResult<{ ticket: string }>> => {
        await lockPhone(tx, phone);
        const [row] = await tx.db
          .select()
          .from(phoneCodes)
          .where(and(eq(phoneCodes.phone, phone), isNull(phoneCodes.verifiedAt), gt(phoneCodes.expiresAt, at)))
          .orderBy(desc(phoneCodes.createdAt))
          .limit(1)
          .for("update");
        if (!row || row.attempts >= CODE_TRIES) return orderRefused("wrong_code", "code");
        const expected = Buffer.from(row.codeHash, "hex");
        const given = Buffer.from(sha256(`${row.id}:${code}`), "hex");
        if (!timingSafeEqual(expected, given)) {
          await tx.db.update(phoneCodes).set({ attempts: row.attempts + 1 }).where(eq(phoneCodes.id, row.id));
          return orderRefused("wrong_code", "code");
        }
        const ticket = randomBytes(32).toString("base64url");
        await tx.db.update(phoneCodes).set({ ticketHash: sha256(ticket), verifiedAt: at, expiresAt: new Date(at.getTime() + TICKET_MINUTES * 60_000) }).where(eq(phoneCodes.id, row.id));
        return { ok: true, value: { ticket } };
      });
    },
  };
}

export type PhoneVerification = ReturnType<typeof createPhoneVerification>;
