import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog } from "@/modules/catalog";
import { createInventory, INVENTORY_PERMISSIONS } from "@/modules/inventory";
import { createPool } from "@/shared/db/client";
import { migrateDown, migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { createRequestContext, type Permission } from "@/shared/kernel/authorization";
import { SmsError, type SmsMessage, type SmsPort } from "@/shared/sms/sms";

import { createOrders, type Orders, type PlaceOrderInput } from "./application/orders";
import { createPaymentSettings, type PaymentSettingsInput } from "./application/payment-settings";
import { CODE_TRIES, createPhoneVerification, type PhoneVerification } from "./application/phone-verification";
import { COMMERCE_PERMISSIONS } from "./domain/permissions";

// Migration 0007, confirming mobile numbers with SMS codes and texting the owner (ADR-049), against a
// throwaway PostgreSQL as the least-privilege application role.

let db: TestDatabase;
let appPool: Pool;
let variantId: string;
let clock = new Date("2026-12-20T10:00:00Z");
const sent: SmsMessage[] = [];
let smsFails = false;
const sms: SmsPort = {
  async send(message) {
    if (smsFails) throw new SmsError("down");
    sent.push(message);
  },
};
const told: { number: number; totalMinor: number }[] = [];
let tellFails = false;

const owner = () => {
  const allowed = new Set<string>([...Object.values(COMMERCE_PERMISSIONS), ...Object.values(CATALOG_PERMISSIONS), ...Object.values(INVENTORY_PERMISSIONS)]);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "00000000-0000-7000-8000-0000000000aa", sessionId: "s-1" }, authorizer: { isAllowed: async (_a: unknown, p: Permission) => allowed.has(p) } });
};
const codes = (result: { ok: boolean; issues?: readonly { code: string }[] }) => (result.ok ? [] : (result.issues ?? []).map((i) => i.code));
const lastCode = () => {
  const message = sent.at(-1);
  expect(message?.template).toBe("otp");
  return message!.tokens[0]!;
};
const later = (seconds: number) => {
  clock = new Date(clock.getTime() + seconds * 1000);
};

const phone = "09121234567";
const token = (n: number) => String(n).padStart(43, "t");
const order = (n: number, verification: string | null, expectedTotalMinor = 10_500_000): PlaceOrderInput => ({
  token: token(n),
  customer: { name: "Sara", phone, city: "Tehran", address: "Valiasr", postalCode: "1234567890", note: "" },
  lines: [{ variantId, sku: "COAT-1", nameFa: "پالتو", nameEn: "Coat", optionsFa: "", optionsEn: "", quantity: 1, unitMinor: 10_000_000 }],
  expectedTotalMinor,
  verification,
});
const card: PaymentSettingsInput = { cardNumber: "4242424242424242", holderName: "Owner", bankName: "", shippingMinor: 500_000, contact: "0912", notifyPhone: "09350000000", verifyPhone: true, enabled: true, version: 0 };

let verification: PhoneVerification;
let orders: Orders;

beforeEach(async () => {
  sent.length = 0;
  told.length = 0;
  smsFails = false;
  tellFails = false;
  clock = new Date("2026-12-20T10:00:00Z");
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  verification = createPhoneVerification({ pool: appPool, sms, now: () => clock });
  orders = createOrders({
    pool: appPool,
    now: () => clock,
    onPaymentReported: async (o) => {
      if (tellFails) throw new Error("down");
      told.push(o);
    },
  });
  const catalog = createCatalog({ pool: appPool });
  const category = await catalog.categories.create(owner(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] });
  if (!category.ok) throw new Error("category");
  const product = await catalog.products.create(owner(), { primaryCategoryId: category.value.categoryId, translations: [{ locale: "fa", name: "پالتو" }] });
  if (!product.ok) throw new Error("product");
  const made = await catalog.variants.create(owner(), { productId: product.value.productId, variants: [{ sku: "COAT-1", values: [] }] });
  if (!made.ok) throw new Error("variant");
  variantId = made.value.variants[0]!.variantId;
  expect((await createInventory({ pool: appPool }).setOnHand(owner(), { variantId, quantity: 3, requestId: "first-count" })).ok).toBe(true);
  expect((await createPaymentSettings({ pool: appPool, smsConfigured: true }).save(owner(), card)).ok).toBe(true);
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

describe("payment settings for text messages", () => {
  it("keep the owner's number and refuse to ask for codes when no SMS service is set up", async () => {
    const without = createPaymentSettings({ pool: appPool, smsConfigured: false });
    expect(codes(await without.save(owner(), { ...card, version: 1 }))).toEqual(["sms_not_configured"]);
    expect(codes(await without.save(owner(), { ...card, verifyPhone: false, notifyPhone: "12", version: 1 }))).toEqual(["invalid_notify_phone"]);
    const withSms = createPaymentSettings({ pool: appPool, smsConfigured: true });
    expect(await withSms.notifyTarget()).toBe("09350000000");
    expect((await withSms.save(owner(), { ...card, notifyPhone: " ۰۹۳۵۱۱۱۱۱۱۱ ", version: 1 })).ok).toBe(true);
    expect(await withSms.notifyTarget()).toBe("09351111111");
  });

  it("close the shop rather than ask for codes that cannot be sent", async () => {
    expect(await createPaymentSettings({ pool: appPool, smsConfigured: true }).shopTerms()).toMatchObject({ open: true, verifyPhone: true });
    expect(await createPaymentSettings({ pool: appPool, smsConfigured: false }).shopTerms()).toMatchObject({ open: false, verifyPhone: true });
  });
});

describe("asking for a code", () => {
  it("texts six digits, and keeps only their hash", async () => {
    expect((await verification.request("۰۹۱۲ ۱۲۳ ۴۵۶۷")).ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: phone, template: "otp" });
    expect(lastCode()).toMatch(/^\d{6}$/);
    const { rows } = await db.pool.query("SELECT code_hash FROM phone_codes");
    expect(JSON.stringify(rows)).not.toContain(lastCode());
  });

  it("refuses a bad number, and a second code within a minute, and the sixth in an hour", async () => {
    expect(codes(await verification.request("12345"))).toEqual(["invalid_phone"]);
    expect((await verification.request(phone)).ok).toBe(true);
    expect(codes(await verification.request(phone))).toEqual(["code_wait"]);
    for (let n = 0; n < 4; n++) {
      later(61);
      expect((await verification.request(phone)).ok).toBe(true);
    }
    later(61);
    expect(codes(await verification.request(phone))).toEqual(["too_many_codes"]);
    expect(sent).toHaveLength(5);
  });

  it("stops the whole shop after 200 codes in an hour", async () => {
    const values = Array.from({ length: 200 }, (_, i) => `('0913${String(i).padStart(7, "0")}', '${"a".repeat(64)}', '${clock.toISOString()}', '${new Date(clock.getTime() + 600_000).toISOString()}')`).join(",");
    await db.pool.query(`INSERT INTO phone_codes (phone, code_hash, created_at, expires_at) VALUES ${values}`);
    expect(codes(await verification.request(phone))).toEqual(["sms_busy"]);
  });

  it("says so when the text could not be sent, and the code does not work", async () => {
    smsFails = true;
    expect(codes(await verification.request(phone))).toEqual(["sms_failed"]);
    smsFails = false;
    expect(codes(await createPhoneVerification({ pool: appPool, sms: null, now: () => clock }).request(phone))).toEqual(["sms_unavailable"]);
  });
});

describe("entering the code", () => {
  beforeEach(async () => {
    expect((await verification.request(phone)).ok).toBe(true);
  });

  it("gives a ticket for the right code, and nothing for a wrong, expired or foreign one", async () => {
    const right = lastCode();
    const wrong = right === "000000" ? "111111" : "000000";
    expect(codes(await verification.verify(phone, wrong))).toEqual(["wrong_code"]);
    expect(codes(await verification.verify("09129999999", right))).toEqual(["wrong_code"]);
    expect(codes(await verification.verify(phone, "12"))).toEqual(["wrong_code"]);
    const ok = await verification.verify(phone, right.replace(/\d/g, (d) => String.fromCharCode(0x6f0 + Number(d))));
    expect(ok).toMatchObject({ ok: true });
    expect(codes(await verification.verify(phone, right))).toEqual(["wrong_code"]);
  });

  it("stops accepting a code after a few wrong tries, even the right one", async () => {
    const right = lastCode();
    const wrong = right === "000000" ? "111111" : "000000";
    for (let n = 0; n < CODE_TRIES; n++) expect(codes(await verification.verify(phone, wrong))).toEqual(["wrong_code"]);
    expect(codes(await verification.verify(phone, right))).toEqual(["wrong_code"]);
  });

  it("does not accept a code after ten minutes", async () => {
    const right = lastCode();
    later(11 * 60);
    expect(codes(await verification.verify(phone, right))).toEqual(["wrong_code"]);
  });
});

describe("placing an order when numbers are confirmed", () => {
  const ticket = async () => {
    expect((await verification.request(phone)).ok).toBe(true);
    const made = await verification.verify(phone, lastCode());
    if (!made.ok) throw new Error("verify");
    return made.value.ticket;
  };

  it("needs a ticket made for this number", async () => {
    expect(codes(await orders.place(order(1, null)))).toEqual(["verification_required"]);
    expect(codes(await orders.place(order(1, "x".repeat(43))))).toEqual(["verification_required"]);
    expect(codes(await orders.place({ ...order(1, await ticket()), customer: { ...order(1, null).customer, phone: "09129999999" } }))).toEqual(["verification_required"]);
  });

  it("uses a ticket up with the order, and an order that is refused leaves it usable", async () => {
    const t = await ticket();
    expect(codes(await orders.place(order(1, t, 1)))).toEqual(["price_changed"]);
    expect(codes(await orders.place({ ...order(1, t), lines: [{ ...order(1, t).lines[0]!, quantity: 4 }], expectedTotalMinor: 40_500_000 }))).toEqual(["not_enough_stock"]);
    expect((await orders.place(order(1, t))).ok).toBe(true);
    // The same request again is the same order; a new order needs a new confirmation.
    expect((await orders.place(order(1, t))).ok).toBe(true);
    expect(codes(await orders.place(order(2, t)))).toEqual(["verification_required"]);
  });

  it("places only one order when two are sent at once with the same ticket", async () => {
    const t = await ticket();
    const results = await Promise.all([orders.place(order(1, t)), orders.place(order(2, t))]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("expires after half an hour", async () => {
    const t = await ticket();
    later(31 * 60);
    expect(codes(await orders.place(order(1, t)))).toEqual(["verification_required"]);
  });

  it("is not asked for when the owner has not switched it on", async () => {
    expect((await createPaymentSettings({ pool: appPool, smsConfigured: true }).save(owner(), { ...card, verifyPhone: false, version: 1 })).ok).toBe(true);
    expect((await orders.place(order(1, null))).ok).toBe(true);
  });
});

describe("news of a reported payment", () => {
  beforeEach(async () => {
    expect((await createPaymentSettings({ pool: appPool, smsConfigured: true }).save(owner(), { ...card, verifyPhone: false, version: 1 })).ok).toBe(true);
    expect((await orders.place(order(1, null))).ok).toBe(true);
  });

  it("is passed on once, with the number and the total", async () => {
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    expect(told).toEqual([{ number: 1001, totalMinor: 10_500_000 }]);
  });

  it("never stops the report when it cannot be passed on", async () => {
    tellFails = true;
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    expect((await orders.view(token(1)))?.state).toBe("payment_review");
  });

  it("is not passed on for a report that was refused", async () => {
    expect(codes(await orders.reportPayment(token(1), "1"))).toEqual(["invalid_reference"]);
    expect(told).toEqual([]);
  });
});

describe("a signed-in customer's own orders", () => {
  beforeEach(async () => {
    expect((await createPaymentSettings({ pool: appPool, smsConfigured: true }).save(owner(), { ...card, verifyPhone: false, version: 1 })).ok).toBe(true);
    expect((await orders.place(order(1, null))).ok).toBe(true);
  });

  it("lists, shows and takes the report of the orders of their own number only", async () => {
    expect(await orders.listForPhone(phone)).toMatchObject([{ number: 1001, state: "awaiting_payment", totalMinor: 10_500_000 }]);
    expect(await orders.listForPhone("09129999999")).toEqual([]);
    expect(await orders.viewForPhone(phone, 1001)).toMatchObject({ number: 1001, payTo: { cardNumber: "4242424242424242" } });
    expect(await orders.viewForPhone("09129999999", 1001)).toBeNull();
    expect(await orders.viewForPhone(phone, 9999)).toBeNull();
    expect(codes(await orders.reportPaymentForPhone("09129999999", 1001, "12345678"))).toEqual(["order_not_found"]);
    expect(told).toEqual([]);
    expect((await orders.reportPaymentForPhone(phone, 1001, "12345678")).ok).toBe(true);
    expect(told).toEqual([{ number: 1001, totalMinor: 10_500_000 }]);
    expect(await orders.viewForPhone(phone, 1001)).toMatchObject({ state: "payment_review", payTo: null });
  });
});

describe("migration 0007", () => {
  it("leaves the application role no way to delete codes, and reverts only when nothing is stored", async () => {
    expect((await verification.request(phone)).ok).toBe(true);
    await expect(appPool.query("DELETE FROM phone_codes")).rejects.toMatchObject({ code: "42501" });
    // 0008 comes after it and is empty here, so it goes first.
    expect(await migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).toEqual({ reverted: ["0008_customers"] });
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM phone_codes");
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM payment_settings");
    expect(await migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 1, production: false })).toEqual({ reverted: ["0007_phone_checks"] });
  });
});

