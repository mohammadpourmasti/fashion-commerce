import { describe, expect, it } from "vitest";

import type { AuditView } from "@/modules/identity";
import { dictionaries } from "@/shared/i18n/dictionaries";

import { describeAudit } from "./audit-text";

const base: AuditView = {
  id: "1",
  occurredAt: new Date("2030-01-01T00:00:00Z"),
  type: "identity.role.assign",
  outcome: "success",
  actor: { type: "user", id: "a", label: "owner@example.com" },
  subject: { type: "user", id: "b", label: "sara@example.com" },
  metadata: { role: "stock_keeper" },
};

const strip = (text: string) => text.replace(/[⁨⁩]/g, "");

describe("describeAudit", () => {
  it("names who did what to whom, with the role's own name", () => {
    expect(strip(describeAudit(base, dictionaries.en, "en"))).toBe("owner@example.com gave sara@example.com the role Stock keeper");
    expect(strip(describeAudit(base, dictionaries.fa, "fa"))).toContain("انباردار");
  });

  it("keeps an email in its own direction inside a Persian sentence", () => {
    const text = describeAudit(base, dictionaries.fa, "fa");
    expect(text).toContain("⁨owner@example.com⁩");
  });

  it("says so when an account has been removed, and when nobody was signed in", () => {
    const gone = { ...base, actor: { type: "anonymous" as const, id: null, label: null }, subject: { type: "user", id: "b", label: null }, type: "identity.user.disable", metadata: {} };
    expect(strip(describeAudit(gone, dictionaries.en, "en"))).toBe("Someone not signed in disabled the account a removed account");
  });

  it("calls a sign-in that worked a sign-in, and one that did not an attempt", () => {
    const login = { ...base, type: "auth.login", subject: null, metadata: {} };
    expect(strip(describeAudit(login, dictionaries.en, "en"))).toBe("owner@example.com signed in");
    expect(strip(describeAudit({ ...login, outcome: "failure", actor: { type: "anonymous", id: null, label: null } }, dictionaries.en, "en"))).toBe("Someone not signed in tried to sign in");
  });

  it("shows the refused permission", () => {
    const denied = { ...base, type: "authz.denied", outcome: "denied" as const, subject: null, metadata: { permission: "commerce:discounts.manage" } };
    expect(strip(describeAudit(denied, dictionaries.en, "en"))).toBe("owner@example.com was refused: commerce:discounts.manage");
  });

  it("falls back to the raw kind for events it has no sentence for, and to the role key for an unknown role", () => {
    expect(strip(describeAudit({ ...base, type: "catalog.thing.happened", metadata: {} }, dictionaries.en, "en"))).toBe("Other event: catalog.thing.happened");
    expect(strip(describeAudit({ ...base, metadata: { role: "mystery" } }, dictionaries.en, "en"))).toContain("the role mystery");
  });

  it("names a product change by what it was called, in the reader's language, with its figures", () => {
    const shop = (type: string, metadata: AuditView["metadata"]) => ({ ...base, type, subject: { type: "variant", id: "v", label: null }, metadata });
    const label = { nameFa: "کت آوا", nameEn: "Ava blazer", sku: "AV1-01" };
    expect(strip(describeAudit(shop("commerce.price.change", { ...label, amountMinor: 48_500_000, previousAmountMinor: 40_000_000, compareAtMinor: null }), dictionaries.en, "en"))).toBe(
      "owner@example.com changed the price of Ava blazer — AV1-01 from 4,000,000 Toman to 4,850,000 Toman",
    );
    // The price before discount, whenever it changed, with what it was.
    const onSale = shop("commerce.price.change", { ...label, amountMinor: 40_000_000, previousAmountMinor: 48_500_000, compareAtMinor: 48_500_000, previousCompareAtMinor: null });
    expect(strip(describeAudit(onSale, dictionaries.en, "en"))).toContain("to 4,000,000 Toman; price before discount: 4,850,000 Toman");
    const ended = shop("commerce.price.compare", { ...label, amountMinor: 40_000_000, previousAmountMinor: 40_000_000, compareAtMinor: null, previousCompareAtMinor: 48_500_000 });
    expect(strip(describeAudit(ended, dictionaries.en, "en"))).toBe("owner@example.com edited the price details of Ava blazer — AV1-01; price before discount removed (it was 4,850,000 Toman)");
    expect(strip(describeAudit(ended, dictionaries.fa, "fa"))).toContain("برداشته شد");
    expect(strip(describeAudit(shop("inventory.stock.set", { ...label, before: 0, after: 12 }), dictionaries.fa, "fa"))).toContain("موجودی کت آوا — AV1-01 را از ۰ به ۱۲");
    expect(strip(describeAudit(shop("commerce.discount.create", { name: "Winter", kind: "percent", value: 10 }), dictionaries.en, "en"))).toBe("owner@example.com added the discount Winter (10%)");
    expect(strip(describeAudit(shop("catalog.product.publish", { nameFa: "کت آوا" }), dictionaries.en, "en"))).toBe("owner@example.com published کت آوا");
    expect(strip(describeAudit(shop("catalog.product.publish", {}), dictionaries.en, "en"))).toBe("owner@example.com published (unnamed)");
  });

  it("has a sentence in both languages for every kind the application writes", () => {
    const written = [
      "auth.login",
      "auth.logout",
      "authz.denied",
      "identity.owner.bootstrap",
      "identity.user.create",
      "identity.user.disable",
      "identity.user.enable",
      "identity.role.assign",
      "identity.role.revoke",
      "identity.role.permissions_sync",
      "identity.password.change",
      "catalog.product.create",
      "catalog.product.update",
      "catalog.product.publish",
      "catalog.product.unpublish",
      "catalog.product.archive",
      "catalog.product.restore",
      "catalog.product.options.change",
      "commerce.order.confirm",
      "commerce.order.cancel",
      "commerce.order.ship",
      "commerce.payment.settings",
      "catalog.product.options.add",
      "catalog.product.options.remove",
      "catalog.product.variants.add",
      "catalog.product.images",
      "catalog.variant.barcode",
      "catalog.variant.discontinue",
      "commerce.price.set",
      "commerce.price.change",
      "commerce.price.compare",
      "inventory.stock.set",
      "commerce.discount.create",
      "commerce.discount.update",
      "commerce.discount.pause",
      "commerce.discount.resume",
    ];
    for (const locale of ["en", "fa"] as const) expect(Object.keys(dictionaries[locale].admin.audit.types)).toEqual(expect.arrayContaining(written));
    expect(Object.keys(dictionaries.fa.admin.audit.types).sort()).toEqual(Object.keys(dictionaries.en.admin.audit.types).sort());
  });
});
