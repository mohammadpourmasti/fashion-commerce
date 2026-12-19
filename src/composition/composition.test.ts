import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import { OWNER_ROLE } from "@/modules/identity";
import { dictionaries } from "@/shared/i18n/dictionaries";

import { COMMERCE_PERMISSIONS } from "@/modules/commerce";
import { ADMIN_SECTIONS, findAdminSection } from "./admin-sections";
import { applicationAuthorization } from "./authorization";
import { presentedCookie } from "./staff-session";

const src = resolve(process.cwd(), "src");
const filesUnder = (dir: string) =>
  (readdirSync(join(src, dir), { recursive: true, encoding: "utf8" }) as string[]).map((f) => join(src, dir, f)).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

describe("the application's permission catalog", () => {
  it("contains the catalog of every module that declares one", () => {
    const declared = filesUnder("modules").flatMap((file) => [...readFileSync(file, "utf8").matchAll(/export const (\w+): AuthorizationCatalog\b/g)].map((m) => m[1]!));
    const merged = /mergeCatalogs\(([^)]*)\)/.exec(readFileSync(join(src, "composition/authorization.ts"), "utf8"))?.[1]?.split(",").map((name) => name.trim());
    expect(declared.length).toBeGreaterThan(1);
    expect(merged?.sort()).toEqual(declared.sort());
  });

  it("contains every catalog a module exports, however its type is written", async () => {
    const found: string[] = [];
    for (const name of readdirSync(join(src, "modules"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
      const exported = (await import(/* @vite-ignore */ pathToFileURL(join(src, "modules", name, "index.ts")).href)) as Record<string, unknown>;
      for (const value of Object.values(exported)) {
        const { permissions, roles } = (typeof value === "object" && value !== null ? value : {}) as { permissions?: { key: string }[]; roles?: { key: string }[] };
        if (Array.isArray(permissions) && Array.isArray(roles)) found.push(...permissions.map((p) => p.key), ...roles.map((r) => r.key));
      }
    }
    expect(found.sort()).toEqual([...applicationAuthorization.permissions, ...applicationAuthorization.roles].map((x) => x.key).sort());
  });

  it("has exactly one role with every permission", () => {
    expect(applicationAuthorization.roles.filter((role) => role.permissions === "*").map((role) => role.key)).toEqual([OWNER_ROLE]);
  });

  it("is the only catalog the scripts synchronise", () => {
    for (const script of ["identity-create-admin.ts", "identity-sync.ts"]) {
      const source = readFileSync(resolve("scripts", script), "utf8");
      expect(source, script).toMatch(/syncAuthorizationCatalog\([^;]*applicationAuthorization\)/);
      expect(source, script).not.toContain("identityCatalog");
    }
  });
});

describe("error logs", () => {
  it("never print an error itself or its message, which can hold a query and its parameters", () => {
    const files = [...filesUnder("app/(admin)"), ...filesUnder("composition"), resolve("scripts/identity-create-admin.ts"), resolve("scripts/identity-sync.ts")];
    for (const file of files) {
      for (const [call] of readFileSync(file, "utf8").matchAll(/console\.\w+\(.*error.*/g)) expect(call, file).toContain("describeError(error)");
    }
  });
});

describe("admin sections", () => {
  it("each need a permission that exists, and have a name in every language", () => {
    const known = new Set<string>(applicationAuthorization.permissions.map((p) => p.key));
    expect(findAdminSection("discounts")?.permission).toBe(COMMERCE_PERMISSIONS.discountsRead);
    expect(findAdminSection("orders")?.permission).toBe(COMMERCE_PERMISSIONS.ordersRead);
    expect(findAdminSection("payment")?.permission).toBe(COMMERCE_PERMISSIONS.paymentsManage);
    for (const section of ADMIN_SECTIONS) {
      expect(known.has(section.permission), section.key).toBe(true);
      for (const dict of Object.values(dictionaries)) expect(dict.admin.sections[section.key]).toBeTruthy();
    }
    expect(new Set(ADMIN_SECTIONS.map((s) => s.key)).size).toBe(ADMIN_SECTIONS.length);
  });

  it("are found by exact key only", () => {
    expect(findAdminSection("products")?.key).toBe("products");
    for (const key of ["", "Products", "login", "__proto__", "constructor"]) expect(findAdminSection(key)).toBeUndefined();
  });
});

describe("admin pages", () => {
  const pages = filesUnder("app/(admin)").filter((file) => /[\\/]page\.tsx$/.test(file));

  it("all check access themselves, because a layout does not run again on navigation", () => {
    expect(pages.length).toBeGreaterThanOrEqual(3);
    for (const page of pages) {
      const source = readFileSync(page, "utf8");
      if (/[\\/]login[\\/]/.test(page)) expect(source).toContain("loadAccess()");
      else expect(source, page).toContain("requireStaff()");
    }
  });

  it("keep the sign-in page and the panel under separate root layouts, so signing in or out is a full page load", () => {
    const layouts = filesUnder("app/(admin)").filter((file) => /[\\/]layout\.tsx$/.test(file)).map((file) => file.replaceAll("\\", "/").split("/admin/").at(-1));
    expect(layouts.sort()).toEqual(["(panel)/layout.tsx", "(sign-in)/layout.tsx"]);
  });

  it("never put signed-in data in a shared cache", () => {
    for (const file of filesUnder("app/(admin)")) expect(readFileSync(file, "utf8"), file).not.toMatch(/["']use cache/);
  });
});

describe("presentedCookie", () => {
  it("passes on the only session cookie", () => {
    expect(presentedCookie("a=1; session=tok; b=2", "session", "tok")).toBe("session=tok");
  });

  it("prefers a cookie written earlier in the same request over the one the browser sent", () => {
    expect(presentedCookie("session=old", "session", "new")).toBe("session=new");
    expect(presentedCookie(null, "session", "new")).toBe("session=new");
  });

  it("is null without a cookie, after it was cleared, and when the browser sent the name twice", () => {
    expect(presentedCookie(null, "session", undefined)).toBeNull();
    expect(presentedCookie("session=old", "session", "")).toBeNull();
    expect(presentedCookie("session=one; session=two", "session", "two")).toBeNull();
  });

  it("does not mistake other names or a bare word for the session cookie", () => {
    expect(presentedCookie("xsession=1; session2=2; session; session=tok", "session", "tok")).toBe("session=tok");
  });
});
