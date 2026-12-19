import { describe, expect, it } from "vitest";

import { checkCustomer, latinDigits, normalizeCardNumber, normalizePhone, normalizeReference, orderState } from "./orders";

describe("order rules", () => {
  it("reads Persian and Arabic-Indic digits", () => {
    expect(latinDigits("۰۱۲۳۴۵۶۷۸۹ ٠١٢٣٤٥٦٧٨٩ 42")).toBe("0123456789 0123456789 42");
  });

  it.each(["09121234567", "۰۹۱۲۱۲۳۴۵۶۷", "+98 912 123 4567", "00989121234567", "989121234567", "9121234567", "0912-123-4567"])("accepts the mobile number %s", (typed) => {
    expect(normalizePhone(typed)).toBe("09121234567");
  });

  it.each(["", "0912123456", "091212345678", "02188776655", "mobile"])("refuses %s as a mobile number", (typed) => {
    expect(normalizePhone(typed)).toBeNull();
  });

  it("accepts only a card number that passes the check digit", () => {
    expect(normalizeCardNumber("4242 4242 4242 4242")).toBe("4242424242424242");
    expect(normalizeCardNumber("۴۲۴۲-۴۲۴۲-۴۲۴۲-۴۲۴۲")).toBe("4242424242424242");
    expect(normalizeCardNumber("4242424242424241")).toBeNull();
    expect(normalizeCardNumber("42424242")).toBeNull();
  });

  it("reads a tracking number", () => {
    expect(normalizeReference(" ۱۲۳۴ ۵۶۷۸ ")).toBe("12345678");
    expect(normalizeReference("12")).toBeNull();
    expect(normalizeReference("<script>")).toBeNull();
  });

  it("names every problem of an address form at once", () => {
    const result = checkCustomer({ name: " ", phone: "1", city: "", address: "", postalCode: "12", note: "x".repeat(501) });
    expect(result.ok ? [] : result.issues.map((i) => i.code)).toEqual(["name_required", "invalid_phone", "city_required", "address_required", "invalid_postal_code", "text_too_long"]);
  });

  it("trims and normalises a good address form", () => {
    expect(checkCustomer({ name: " سارا ", phone: "۰۹۱۲۱۲۳۴۵۶۷", city: "تهران", address: " خیابان ولیعصر ", postalCode: "۱۲۳۴۵-۶۷۸۹۰", note: "" })).toEqual({
      ok: true,
      value: { name: "سارا", phone: "09121234567", city: "تهران", address: "خیابان ولیعصر", postalCode: "1234567890", note: "" },
    });
  });

  it("shows an unpaid order as expired once its time is over, and nothing else", () => {
    const end = new Date("2030-01-01T10:00:00Z");
    expect(orderState("awaiting_payment", end, new Date("2030-01-01T09:59:59Z"))).toBe("awaiting_payment");
    expect(orderState("awaiting_payment", end, end)).toBe("expired");
    expect(orderState("payment_review", end, new Date("2031-01-01"))).toBe("payment_review");
  });
});
