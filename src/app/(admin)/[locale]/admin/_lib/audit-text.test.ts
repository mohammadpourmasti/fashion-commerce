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
    expect(strip(describeAudit(base, dictionaries.en))).toBe("owner@example.com gave sara@example.com the role Stock keeper");
    expect(strip(describeAudit(base, dictionaries.fa))).toContain("انباردار");
  });

  it("keeps an email in its own direction inside a Persian sentence", () => {
    const text = describeAudit(base, dictionaries.fa);
    expect(text).toContain("⁨owner@example.com⁩");
  });

  it("says so when an account has been removed, and when nobody was signed in", () => {
    const gone = { ...base, actor: { type: "anonymous" as const, id: null, label: null }, subject: { type: "user", id: "b", label: null }, type: "identity.user.disable", metadata: {} };
    expect(strip(describeAudit(gone, dictionaries.en))).toBe("Someone not signed in disabled the account a removed account");
  });

  it("calls a sign-in that worked a sign-in, and one that did not an attempt", () => {
    const login = { ...base, type: "auth.login", subject: null, metadata: {} };
    expect(strip(describeAudit(login, dictionaries.en))).toBe("owner@example.com signed in");
    expect(strip(describeAudit({ ...login, outcome: "failure", actor: { type: "anonymous", id: null, label: null } }, dictionaries.en))).toBe("Someone not signed in tried to sign in");
  });

  it("shows the refused permission", () => {
    const denied = { ...base, type: "authz.denied", outcome: "denied" as const, subject: null, metadata: { permission: "commerce:discounts.manage" } };
    expect(strip(describeAudit(denied, dictionaries.en))).toBe("owner@example.com was refused: commerce:discounts.manage");
  });

  it("falls back to the raw kind for events it has no sentence for, and to the role key for an unknown role", () => {
    expect(strip(describeAudit({ ...base, type: "catalog.thing.happened", metadata: {} }, dictionaries.en))).toBe("Other event: catalog.thing.happened");
    expect(strip(describeAudit({ ...base, metadata: { role: "mystery" } }, dictionaries.en))).toContain("the role mystery");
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
    ];
    for (const locale of ["en", "fa"] as const) expect(Object.keys(dictionaries[locale].admin.audit.types)).toEqual(expect.arrayContaining(written));
    expect(Object.keys(dictionaries.fa.admin.audit.types).sort()).toEqual(Object.keys(dictionaries.en.admin.audit.types).sort());
  });
});
