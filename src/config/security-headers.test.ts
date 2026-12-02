import { describe, expect, it } from "vitest";

import { adminSecurityHeaders } from "./security-headers";

const headers = (development: boolean) => new Map(adminSecurityHeaders({ development }).map((h) => [h.key, h.value]));
const directives = (development: boolean) =>
  new Map((headers(development).get("Content-Security-Policy") ?? "").split("; ").map((d) => [d.split(" ")[0]!, d.split(" ").slice(1)]));

describe("admin security headers", () => {
  it("refuse framing, plugins, a changed base URL and forms that post to another site", () => {
    const policy = directives(false);
    expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'none'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(headers(false).get("X-Frame-Options")).toBe("DENY");
  });

  it("allow no other site as a source of anything", () => {
    for (const [name, sources] of directives(false)) {
      for (const source of sources) expect(["'self'", "'none'", "'unsafe-inline'", "data:", "blob:"], name).toContain(source);
    }
    expect(directives(false).get("script-src")).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it("allow eval in development only", () => {
    expect(directives(true).get("script-src")).toContain("'unsafe-eval'");
    expect(headers(false).get("Content-Security-Policy")).not.toContain("unsafe-eval");
  });

  it("keep the origin on same-site requests, which the CSRF check needs, and keep the admin out of search", () => {
    expect(headers(false).get("Referrer-Policy")).toBe("same-origin");
    expect(headers(false).get("X-Robots-Tag")).toContain("noindex");
  });
});
