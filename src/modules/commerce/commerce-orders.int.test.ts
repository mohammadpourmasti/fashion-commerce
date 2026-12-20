import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CATALOG_PERMISSIONS, createCatalog } from "@/modules/catalog";
import { createInventory, createStorefrontStock, INVENTORY_PERMISSIONS, type Inventory } from "@/modules/inventory";
import { createPool } from "@/shared/db/client";
import { migrateDown, migrateUp } from "@/shared/db/migrations";
import { REAL_MIGRATIONS } from "@/shared/db/testing/migration-fixtures";
import { createTestDatabase, type TestDatabase } from "@/shared/db/testing/test-database";
import { AuthorizationError, createRequestContext, type Permission } from "@/shared/kernel/authorization";

import { createOrders, type OrderLineInput, type Orders, type PlaceOrderInput } from "./application/orders";
import { createPaymentSettings, type PaymentSettingsInput, type PaymentSettingsService } from "./application/payment-settings";
import { COMMERCE_PERMISSIONS } from "./domain/permissions";

// Migration 0006, stock holds and the order services (ADR-048) against a throwaway PostgreSQL, as the
// least-privilege application role.

let db: TestDatabase;
let appPool: Pool;
let orders: Orders;
let settings: PaymentSettingsService;
let inventory: Inventory;
let variantId: string;

const ctxWith = (permissions: readonly Permission[]) => {
  const allowed = new Set<string>(permissions);
  return createRequestContext({ requestId: "req-test", actor: { kind: "user", userId: "00000000-0000-7000-8000-0000000000aa", sessionId: "s-1" }, authorizer: { isAllowed: async (_a, p) => allowed.has(p) } });
};
const owner = () => ctxWith([...Object.values(COMMERCE_PERMISSIONS), ...Object.values(CATALOG_PERMISSIONS), ...Object.values(INVENTORY_PERMISSIONS)]);
const codes = (result: { ok: boolean; issues?: readonly { code: string }[] }) => (result.ok ? [] : (result.issues ?? []).map((i) => i.code));

const card: PaymentSettingsInput = { cardNumber: "4242 4242 4242 4242", holderName: "Owner", bankName: "Melli", shippingMinor: 500_000, contact: "021-00000000", notifyPhone: "", verifyPhone: false, enabled: true, version: 0 };
const token = (n: number) => String(n).padStart(43, "t");
const line = (quantity: number): OrderLineInput => ({ variantId, sku: "COAT-1", nameFa: "پالتو", nameEn: "Coat", optionsFa: "", optionsEn: "", quantity, unitMinor: 10_000_000 });
const order = (n: number, quantity = 2, phone = "09121234567"): PlaceOrderInput => ({
  token: token(n),
  customer: { name: "Sara", phone, city: "Tehran", address: "Valiasr", postalCode: "1234567890", note: "" },
  lines: [line(quantity)],
  expectedTotalMinor: 10_000_000 * quantity + 500_000,
});

const stock = async () => {
  const { rows } = await db.pool.query("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1", [variantId]);
  return { onHand: rows[0]?.on_hand as number, reserved: rows[0]?.reserved as number };
};
const runOut = () => db.pool.query("UPDATE stock_holds SET expires_at = now() - interval '1 minute' WHERE expires_at IS NOT NULL");
const only = async () => {
  const [summary] = await orders.list(owner());
  const found = await orders.get(owner(), summary!.id);
  return found!;
};

beforeEach(async () => {
  db = await createTestDatabase();
  await migrateUp(db.pool, { directory: REAL_MIGRATIONS, appRole: db.appRole });
  appPool = createPool(db.url, { max: 8, options: `-c role=${db.appRole}` });
  orders = createOrders({ pool: appPool });
  settings = createPaymentSettings({ pool: appPool });
  inventory = createInventory({ pool: appPool });
  const catalog = createCatalog({ pool: appPool });
  const category = await catalog.categories.create(owner(), { key: "women", translations: [{ locale: "fa", name: "بانوان" }] });
  if (!category.ok) throw new Error("category");
  const product = await catalog.products.create(owner(), { primaryCategoryId: category.value.categoryId, translations: [{ locale: "fa", name: "پالتو" }] });
  if (!product.ok) throw new Error("product");
  const made = await catalog.variants.create(owner(), { productId: product.value.productId, variants: [{ sku: "COAT-1", values: [] }] });
  if (!made.ok) throw new Error("variant");
  variantId = made.value.variants[0]!.variantId;
  expect((await inventory.setOnHand(owner(), { variantId, quantity: 3, requestId: "first-count" })).ok).toBe(true);
  expect((await settings.save(owner(), card)).ok).toBe(true);
});

afterEach(async () => {
  await appPool?.end();
  await db?.cleanup();
});

describe("payment settings", () => {
  it("need their own permission", async () => {
    const staff = ctxWith([COMMERCE_PERMISSIONS.ordersRead, COMMERCE_PERMISSIONS.ordersManage]);
    await expect(settings.get(staff)).rejects.toBeInstanceOf(AuthorizationError);
    await expect(settings.save(staff, card)).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("keep the card as digits and tell the shop only whether it is open and what shipping costs", async () => {
    expect(await settings.get(owner())).toMatchObject({ cardNumber: "4242424242424242", version: 1 });
    expect(await settings.shopTerms()).toEqual({ open: true, shippingMinor: 500_000, verifyPhone: false });
  });

  it("do not open ordering without a way for shoppers to reach the shop", async () => {
    expect(codes(await settings.save(owner(), { ...card, contact: "  ", version: 1 }))).toEqual(["contact_required"]);
    expect((await settings.save(owner(), { ...card, contact: "", enabled: false, version: 1 })).ok).toBe(true);
  });

  it("refuse a mistyped card and a save made over someone else's", async () => {
    expect(codes(await settings.save(owner(), { ...card, cardNumber: "4242424242424241", version: 1 }))).toEqual(["invalid_card"]);
    expect((await settings.save(owner(), { ...card, holderName: "Someone", version: 1 })).ok).toBe(true);
    expect(codes(await settings.save(owner(), { ...card, version: 1 }))).toEqual(["settings_changed"]);
  });
});

describe("placing an order", () => {
  it("keeps the pieces aside and shows the card only through the secret link", async () => {
    expect((await orders.place(order(1))).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 3, reserved: 2 });
    expect(await orders.view(token(1))).toMatchObject({ state: "awaiting_payment", totalMinor: 20_500_000, payTo: { cardNumber: "4242424242424242", holderName: "Owner" }, lines: [{ quantity: 2, nameEn: "Coat" }] });
    expect(await orders.view(token(2))).toBeNull();
    expect(await orders.view("short")).toBeNull();
    const { rows } = await db.pool.query("SELECT token_hash FROM orders");
    expect(rows[0].token_hash).not.toContain(token(1));
  });

  it("is the same order when the request is repeated", async () => {
    const first = await orders.place(order(1));
    expect(await orders.place(order(1))).toEqual(first);
    expect(await stock()).toEqual({ onHand: 3, reserved: 2 });
  });

  it("leaves nothing behind when there are not enough pieces", async () => {
    expect(codes(await orders.place(order(1, 4)))).toEqual(["not_enough_stock"]);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(0);
    expect(await stock()).toEqual({ onHand: 3, reserved: 0 });
  });

  it("gives the last pieces to only one of two shoppers who order at once", async () => {
    const results = await Promise.all([orders.place(order(1, 2, "09121111111")), orders.place(order(2, 2, "09122222222"))]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.flatMap((r) => codes(r))).toEqual(["not_enough_stock"]);
    expect(await stock()).toEqual({ onHand: 3, reserved: 2 });
  });

  it("is refused when the total is no longer the one shown, when ordering is closed, or for a bad bag", async () => {
    expect(codes(await orders.place({ ...order(1), expectedTotalMinor: 1 }))).toEqual(["price_changed"]);
    expect(codes(await orders.place({ ...order(1), lines: [] }))).toEqual(["invalid_bag"]);
    expect(codes(await orders.place({ ...order(1), lines: [line(1), line(1)] }))).toEqual(["invalid_bag"]);
    expect(codes(await orders.place({ ...order(1), token: "guessable" }))).toEqual(["invalid_request"]);
    expect((await settings.save(owner(), { ...card, enabled: false, version: 1 })).ok).toBe(true);
    expect(codes(await orders.place(order(1)))).toEqual(["ordering_closed"]);
  });

  it("allows one mobile number only a few unpaid orders at once", async () => {
    for (let n = 1; n <= 3; n++) expect((await orders.place(order(n, 1))).ok).toBe(true);
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 10, requestId: "more-pieces" })).ok).toBe(true);
    expect(codes(await orders.place(order(4, 1)))).toEqual(["too_many_orders"]);
    expect((await orders.place(order(5, 1, "09129999999"))).ok).toBe(true);
  });

  it("counts orders reported as paid against that limit, since a tracking number proves nothing", async () => {
    for (let n = 1; n <= 3; n++) {
      expect((await orders.place(order(n, 1))).ok).toBe(true);
      expect((await orders.reportPayment(token(n), "0000")).ok).toBe(true);
    }
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 10, requestId: "more-pieces" })).ok).toBe(true);
    expect(codes(await orders.place(order(4, 1)))).toEqual(["too_many_orders"]);
  });

  it("takes a late report from a number at its limit, without keeping more pieces aside", async () => {
    expect((await orders.place(order(1, 1))).ok).toBe(true);
    await runOut();
    await db.pool.query("UPDATE orders SET expires_at = now() - interval '1 minute'");
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 10, requestId: "more-pieces" })).ok).toBe(true);
    for (let n = 2; n <= 4; n++) expect((await orders.place(order(n, 1))).ok).toBe(true);
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    expect((await orders.view(token(1)))?.state).toBe("payment_review");
    expect(await stock()).toEqual({ onHand: 10, reserved: 3 });
  });
});

describe("an order for two different pieces, of which only one hold was released", () => {
  let scarfId: string;
  const scarf = async () => {
    const { rows } = await db.pool.query("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1", [scarfId]);
    return { onHand: rows[0]?.on_hand as number, reserved: rows[0]?.reserved as number };
  };

  beforeEach(async () => {
    const catalog = createCatalog({ pool: appPool });
    const { rows } = await db.pool.query("SELECT id FROM categories LIMIT 1");
    const product = await catalog.products.create(owner(), { primaryCategoryId: rows[0].id, translations: [{ locale: "fa", name: "شال" }] });
    if (!product.ok) throw new Error("product");
    const made = await catalog.variants.create(owner(), { productId: product.value.productId, variants: [{ sku: "SCARF-1", values: [] }] });
    if (!made.ok) throw new Error("variant");
    scarfId = made.value.variants[0]!.variantId;
    expect((await inventory.setOnHand(owner(), { variantId: scarfId, quantity: 1, requestId: "scarf-count" })).ok).toBe(true);
    expect((await orders.place({ ...order(1), lines: [line(3), { ...line(1), variantId: scarfId, sku: "SCARF-1" }], expectedTotalMinor: 40_500_000 })).ok).toBe(true);
    await runOut();
  });

  const report = async () => {
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    return (await orders.list(owner(), "payment_review"))[0]!;
  };

  it("cannot be confirmed when another shopper took the released piece", async () => {
    expect((await orders.place(order(2, 3, "09129999999"))).ok).toBe(true);
    const late = await report();
    expect(await scarf()).toEqual({ onHand: 1, reserved: 0 });
    expect(codes(await orders.confirm(owner(), { id: late.id, version: 2 }))).toEqual(["not_enough_stock"]);
    expect(await scarf()).toEqual({ onHand: 1, reserved: 0 });
    expect(await stock()).toEqual({ onHand: 3, reserved: 3 });
  });

  it("cannot be confirmed when a stock count released one piece and left too few", async () => {
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 1, requestId: "fewer-pieces" })).ok).toBe(true);
    const late = await report();
    expect(codes(await orders.confirm(owner(), { id: late.id, version: 2 }))).toEqual(["not_enough_stock"]);
    expect(await scarf()).toEqual({ onHand: 1, reserved: 0 });
  });

  it("is kept whole when the time ran out but nothing was released yet", async () => {
    const late = await report();
    expect(await scarf()).toEqual({ onHand: 1, reserved: 1 });
    expect((await orders.confirm(owner(), { id: late.id, version: 2 })).ok).toBe(true);
    expect(await scarf()).toEqual({ onHand: 0, reserved: 0 });
  });

  it("takes both pieces again when both are there, and confirming deducts both", async () => {
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 5, requestId: "more-pieces" })).ok).toBe(true);
    const late = await report();
    expect(await stock()).toEqual({ onHand: 5, reserved: 3 });
    expect(await scarf()).toEqual({ onHand: 1, reserved: 1 });
    expect((await orders.confirm(owner(), { id: late.id, version: 2 })).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 2, reserved: 0 });
    expect(await scarf()).toEqual({ onHand: 0, reserved: 0 });
  });
});

describe("an order that is not paid in time", () => {
  beforeEach(async () => {
    expect((await orders.place(order(1, 3))).ok).toBe(true);
    await runOut();
  });

  it("no longer counts against what the shop says is in stock", async () => {
    expect((await createStorefrontStock({ pool: appPool }).availability([variantId])).get(variantId)).toEqual({ state: "low", left: 3 });
  });

  it("frees its pieces for the next shopper", async () => {
    expect((await orders.place(order(2, 3, "09129999999"))).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 3, reserved: 3 });
  });

  it("does not stop staff from correcting the count", async () => {
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 1, requestId: "a-new-count" })).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 1, reserved: 0 });
  });

  it("still takes a payment report, and takes the pieces again when they are there", async () => {
    expect((await inventory.setOnHand(owner(), { variantId, quantity: 5, requestId: "a-new-count" })).ok).toBe(true);
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 5, reserved: 3 });
  });

  it("cannot be confirmed once its pieces went to somebody else", async () => {
    expect((await orders.place(order(2, 3, "09129999999"))).ok).toBe(true);
    expect((await orders.reportPayment(token(1), "12345678")).ok).toBe(true);
    const late = (await orders.list(owner(), "payment_review"))[0]!;
    expect(codes(await orders.confirm(owner(), { id: late.id, version: 2 }))).toEqual(["not_enough_stock"]);
    expect((await orders.get(owner(), late.id))?.state).toBe("payment_review");
    expect(await stock()).toEqual({ onHand: 3, reserved: 3 });
  });
});

describe("after the shopper has paid", () => {
  beforeEach(async () => {
    expect((await orders.place(order(1))).ok).toBe(true);
    expect((await orders.reportPayment(token(1), "۱۲۳۴۵۶۷۸")).ok).toBe(true);
  });

  it("the order waits for staff, keeps its pieces and no longer shows the card", async () => {
    await runOut();
    expect(await orders.view(token(1))).toMatchObject({ state: "payment_review", paymentReference: "12345678", payTo: null });
    expect((await orders.place(order(2, 2, "09129999999"))).ok).toBe(false);
  });

  it("confirming takes the pieces out of the stock, once, and records the sale", async () => {
    const waiting = await only();
    expect(await orders.confirm(owner(), { id: waiting.id, version: waiting.version })).toEqual({ ok: true, value: { version: 3 } });
    expect(await stock()).toEqual({ onHand: 1, reserved: 0 });
    expect(codes(await orders.confirm(owner(), { id: waiting.id, version: waiting.version }))).toEqual(["order_changed"]);
    const { rows } = await db.pool.query("SELECT delta_on_hand, on_hand_after, note FROM stock_movements WHERE note LIKE 'order %'");
    expect(rows).toEqual([{ delta_on_hand: -2, on_hand_after: 1, note: "order 1001" }]);
  });

  it("cancelling gives the pieces back", async () => {
    const waiting = await only();
    expect((await orders.cancel(owner(), { id: waiting.id, version: waiting.version })).ok).toBe(true);
    expect(await stock()).toEqual({ onHand: 3, reserved: 0 });
    expect(codes(await orders.reportPayment(token(1), "12345678"))).toEqual(["order_closed"]);
  });

  it("only a confirmed order can be marked as sent, and a sent one cannot be cancelled", async () => {
    const waiting = await only();
    expect(codes(await orders.ship(owner(), { id: waiting.id, version: 2 }))).toEqual(["order_changed"]);
    expect((await orders.confirm(owner(), { id: waiting.id, version: 2 })).ok).toBe(true);
    expect((await orders.ship(owner(), { id: waiting.id, version: 3 })).ok).toBe(true);
    expect(codes(await orders.cancel(owner(), { id: waiting.id, version: 4 }))).toEqual(["order_changed"]);
    expect((await only()).state).toBe("shipped");
  });

  it("reporting again changes nothing, and a tracking number must look like one", async () => {
    expect((await orders.reportPayment(token(1), "99999999")).ok).toBe(true);
    expect((await only()).paymentReference).toBe("12345678");
    expect(codes(await orders.reportPayment(token(1), "1"))).toEqual(["invalid_reference"]);
    expect(codes(await orders.reportPayment(token(9), "12345678"))).toEqual(["order_not_found"]);
  });

  it("reading and changing orders each need their permission", async () => {
    const waiting = await only();
    await expect(orders.list(ctxWith([]))).rejects.toBeInstanceOf(AuthorizationError);
    await expect(orders.get(ctxWith([]), waiting.id)).rejects.toBeInstanceOf(AuthorizationError);
    const reader = ctxWith([COMMERCE_PERMISSIONS.ordersRead]);
    for (const change of [orders.confirm, orders.cancel, orders.ship]) {
      await expect(change(reader, { id: waiting.id, version: waiting.version })).rejects.toBeInstanceOf(AuthorizationError);
    }
  });
});

describe("migration 0006", () => {
  it("leaves the application role no way to write holds or delete orders", async () => {
    await orders.place(order(1));
    await expect(appPool.query("UPDATE stock_holds SET quantity = 1")).rejects.toMatchObject({ code: "42501" });
    await expect(appPool.query("DELETE FROM orders")).rejects.toMatchObject({ code: "42501" });
    await expect(appPool.query("UPDATE order_lines SET unit_minor = 1")).rejects.toMatchObject({ code: "42501" });
  });

  it("refuses to revert while anything is stored, and reverts when empty", async () => {
    // 0008 is empty and goes first; the older ones refuse while settings or orders exist.
    await expect(migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 3, production: false })).rejects.toThrow();
    await db.pool.query("DELETE FROM payment_settings");
    expect(await migrateDown(db.pool, { directory: REAL_MIGRATIONS, steps: 2, production: false })).toEqual({ reverted: ["0007_phone_checks", "0006_orders"] });
  });
});
