import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The proxy reads the environment on every call, so each test stubs it, resets the module cache
 * and imports the proxy fresh (the validated environment is cached per module instance).
 */

const PASSWORD = "a-long-preview-password-1";
const auth = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
const GOOD = auth("client", PASSWORD);

async function load(values: Record<string, string>) {
  vi.resetModules();
  for (const key of ["APP_ENV", "PREVIEW_BASIC_AUTH_USER", "PREVIEW_BASIC_AUTH_PASSWORD", "DATABASE_URL", "MIGRATION_DATABASE_URL"]) vi.stubEnv(key, "");
  vi.stubEnv("NODE_ENV", "production");
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  return (await import("./proxy")).proxy;
}

const previewEnv = { APP_ENV: "preview", PREVIEW_BASIC_AUTH_USER: "client", PREVIEW_BASIC_AUTH_PASSWORD: PASSWORD };
const request = (path: string, headers: Record<string, string> = {}, method = "GET") => new NextRequest(`http://localhost:3000${path}`, { method, headers });

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllEnvs());

describe("preview gate", () => {
  // every kind of path the application serves: pages, localized and not, API routes, static
  // assets, images, public files and the crawler file
  const paths = [
    "/",
    "/fa",
    "/en/some/page",
    "/api/anything",
    "/_next/static/chunks/app.js",
    "/_next/image?url=%2Fa.png&w=64&q=75",
    "/images/editorial/hero.svg",
    "/favicon.ico",
    "/icon.svg",
    "/robots.txt",
    "/sitemap.xml",
  ];

  it.each(paths)("refuses %s without credentials", async (path) => {
    const proxy = await load(previewEnv);
    const response = proxy(request(path));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toMatch(/^Basic realm="Preview"/);
    expect(response.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses wrong credentials, other schemes and other methods", async () => {
    const proxy = await load(previewEnv);
    for (const headers of [{ authorization: auth("client", "wrong") }, { authorization: auth("other", PASSWORD) }, { authorization: "Bearer token" }, { authorization: GOOD.slice(0, -2) }]) {
      expect(proxy(request("/fa", headers)).status).toBe(401);
    }
    for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) expect(proxy(request("/api/x", {}, method)).status).toBe(401);
  });

  it.each(paths.filter((p) => p !== "/robots.txt"))("lets %s through with the right credentials, still marked noindex", async (path) => {
    const proxy = await load(previewEnv);
    const response = proxy(request(path, { authorization: GOOD }));
    expect(response.status).not.toBe(401);
    expect(response.status).not.toBe(503);
    expect(response.headers.get("x-robots-tag")).toMatch(/noindex.*nofollow.*noarchive/);
  });

  it("serves a Disallow-all robots.txt only after authentication", async () => {
    const proxy = await load(previewEnv);
    const response = proxy(request("/robots.txt", { authorization: GOOD }));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("User-agent: *\nDisallow: /\n");
    expect(response.headers.get("x-robots-tag")).toMatch(/noindex/);
  });

  it("keeps locale routing for authenticated page requests", async () => {
    const proxy = await load(previewEnv);
    const redirect = proxy(request("/", { authorization: GOOD, "accept-language": "en-US,en;q=0.9" }));
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get("location")).toBe("http://localhost:3000/en");
    expect(redirect.headers.get("x-robots-tag")).toMatch(/noindex/);
  });
});

describe("production and development", () => {
  it("does not gate or mark anything in production, and keeps locale routing", async () => {
    const proxy = await load({});
    const page = proxy(request("/fa"));
    expect(page.status).toBe(200);
    expect(page.headers.get("x-robots-tag")).toBeNull();
    expect(proxy(request("/_next/static/chunks/app.js")).headers.get("x-robots-tag")).toBeNull();
    const redirect = proxy(request("/", { "accept-language": "fa" }));
    expect(redirect.headers.get("location")).toBe("http://localhost:3000/fa");
    expect(proxy(request("/api/x")).status).toBe(200);
    expect(proxy(request("/images/editorial/hero.svg")).status).toBe(200);
  });

  it("does not localize Next internals, API routes or files", async () => {
    const proxy = await load({});
    for (const path of ["/_next/static/a.js", "/api/health", "/robots.txt", "/images/x.svg"]) {
      expect(proxy(request(path)).headers.get("location")).toBeNull();
    }
  });

  it("refuses to run production with preview credentials present", async () => {
    const proxy = await load({ PREVIEW_BASIC_AUTH_USER: "client", PREVIEW_BASIC_AUTH_PASSWORD: PASSWORD });
    expect(() => proxy(request("/fa"))).toThrow(/Preview-only settings are set/);
  });
});
