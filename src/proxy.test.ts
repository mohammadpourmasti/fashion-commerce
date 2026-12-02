import { NextRequest, type NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The proxy reads the environment on every call, so each test stubs it, resets the module cache
 * and imports the proxy fresh (the validated environment is cached per module instance).
 */

const PASSWORD = "a-long-preview-password-1";
const auth = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
const GOOD = auth("client", PASSWORD);

async function loadProxy(values: Record<string, string>) {
  vi.resetModules();
  for (const key of ["APP_ENV", "PREVIEW_BASIC_AUTH_USER", "PREVIEW_BASIC_AUTH_PASSWORD", "DATABASE_URL", "MIGRATION_DATABASE_URL"]) vi.stubEnv(key, "");
  vi.stubEnv("NODE_ENV", "production");
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  return (await import("./proxy")).proxy;
}

/**
 * Every request except an HTML product page is answered synchronously, so the original tests keep
 * their synchronous shape; the product tests below use `loadProxy` and await.
 */
async function load(values: Record<string, string>) {
  const proxy = await loadProxy(values);
  return (request: NextRequest) => {
    const response = proxy(request);
    expect(response).not.toBeInstanceOf(Promise);
    return response as NextResponse;
  };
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

const HTML = { accept: "text/html,application/xhtml+xml" };

describe("locale cookie (ADR-038)", () => {
  const saved = (response: NextResponse) => response.headers.get("set-cookie");

  it("saves the locale of a page that is really opened, for a year and the whole site", async () => {
    const proxy = await load({});
    for (const headers of [HTML, { ...HTML, cookie: "NEXT_LOCALE=fa" }, { ...HTML, cookie: "NEXT_LOCALE=xx" }]) {
      const cookie = saved(proxy(request("/en/women", headers)));
      expect(cookie).toMatch(/^NEXT_LOCALE=en;/);
      expect(cookie).toMatch(/Path=\//);
      expect(cookie).toMatch(/Max-Age=31536000/);
      expect(cookie).toMatch(/SameSite=lax/i);
    }
  });

  it("does not send the cookie again when it already has that value", async () => {
    const proxy = await load({});
    expect(saved(proxy(request("/en", { ...HTML, cookie: "NEXT_LOCALE=en" })))).toBeNull();
  });

  it.each<[string, string, Record<string, string>, string?]>([
    // Next.js removes its own headers before the proxy runs, so this is all the proxy sees of an
    // RSC navigation or prefetch.
    ["a client navigation or prefetch", "/en/women", { accept: "*/*" }],
    ["a request without Accept", "/en/women", {}],
    ["an RSC request with its markers", "/en/women?_rsc=abc", { ...HTML, rsc: "1" }],
    ["a router prefetch with its marker", "/en/women", { ...HTML, "next-router-prefetch": "1" }],
    ["a browser prefetch", "/en/women", { ...HTML, "sec-purpose": "prefetch" }],
    ["a browser prerender", "/en/women", { ...HTML, "sec-purpose": "prefetch;prerender" }],
    ["a browser prefetch with the older header", "/en/women", { ...HTML, purpose: "prefetch" }],
    ["a POST", "/en/women", HTML, "POST"],
    ["a HEAD", "/en/women", HTML, "HEAD"],
  ])("never changes the saved locale on %s", async (_name, path, headers, method) => {
    const proxy = await load({});
    expect(saved(proxy(request(path, { ...headers, cookie: "NEXT_LOCALE=fa" }, method)))).toBeNull();
    expect(saved(proxy(request(path, headers, method)))).toBeNull();
  });
});


// ---------------------------------------------------------------------------------------------
// Product existence (ADR-035). The lookup is replaced by a mock; the catalog query itself is
// covered by the catalog integration tests.
// ---------------------------------------------------------------------------------------------

const SLUG = "evening-dress";

async function loadWithLookup(lookup: (slug: string) => Promise<boolean>, values: Record<string, string> = {}) {
  vi.resetModules();
  vi.doMock("@/shared/http/product-exists", () => ({ productExists: lookup }));
  return loadProxy(values);
}

describe("product existence", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => {
    vi.doUnmock("@/shared/http/product-exists");
    vi.restoreAllMocks();
  });

  it("lets an existing product through to the page (no rewrite, no status change)", async () => {
    const lookup = vi.fn(async () => true);
    const proxy = await loadWithLookup(lookup);
    for (const locale of ["fa", "en"]) {
      const response = await proxy(request(`/${locale}/products/${SLUG}`, HTML));
      expect(response.status).toBe(200);
      expect(response.headers.get("x-middleware-rewrite")).toBeNull();
      expect(response.headers.get("x-middleware-next")).toBe("1");
    }
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(lookup).toHaveBeenCalledWith(SLUG);
  });

  it("decodes Persian slugs before the lookup", async () => {
    const lookup = vi.fn(async () => true);
    const proxy = await loadWithLookup(lookup);
    await proxy(request(`/fa/products/${encodeURIComponent("پیراهن-مجلسی")}`, HTML));
    expect(lookup).toHaveBeenCalledWith("پیراهن-مجلسی");
  });

  it("rewrites a missing product to the static not-found route, keeping the locale cookie", async () => {
    const lookup = vi.fn(async () => false);
    const proxy = await loadWithLookup(lookup);
    const response = await proxy(request(`/en/products/nope`, HTML));
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/en/product-not-found");
    expect(response.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=en/);
  });

  it("answers a malformed slug as missing without a query", async () => {
    const lookup = vi.fn(async () => true);
    const proxy = await loadWithLookup(lookup);
    const response = await proxy(request("/fa/products/%E0%A4%A", HTML));
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/fa/product-not-found");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("answers 503 (never cached, with Retry-After) when the lookup fails, and does not fail open", async () => {
    const lookup = vi.fn(async () => {
      throw Object.assign(new Error("connect ECONNREFUSED 10.0.0.5:5432 secret-host"), { code: "ECONNREFUSED" });
    });
    const proxy = await loadWithLookup(lookup);
    const response = await proxy(request(`/fa/products/${SLUG}`, HTML));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("5");
    expect(response.headers.get("x-middleware-next")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(await response.text()).toContain('lang="fa" dir="rtl"');
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("ECONNREFUSED");
    expect(logged).not.toContain("secret-host");
    expect(logged).not.toContain("10.0.0.5");
  });

  it("answers 503 when the lookup exceeds the deadline", async () => {
    vi.useFakeTimers();
    try {
      const proxy = await loadWithLookup(() => new Promise<boolean>(() => {}));
      const pending = proxy(request(`/en/products/${SLUG}`, HTML));
      await vi.advanceTimersByTimeAsync(600);
      const response = await pending;
      expect(response.status).toBe(503);
      expect(await response.text()).toContain('lang="en" dir="ltr"');
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs no query for anything but an HTML GET of the exact product path", async () => {
    const lookup = vi.fn(async () => false);
    const proxy = await loadWithLookup(lookup);
    const passes: [string, Record<string, string>, string?][] = [
      ["/fa", HTML],
      ["/en", HTML],
      ["/fa/women", HTML],
      ["/en/children?page=2", HTML],
      ["/fa/cart", HTML],
      ["/fa/products", HTML],
      ["/fa/products/", HTML],
      ["/fa/products/a/b", HTML],
      ["/de/products/x", HTML],
      ["/products/x", HTML],
      ["/fa/product-not-found", HTML],
      [`/fa/products/${SLUG}?_rsc=abc`, HTML],
      [`/fa/products/${SLUG}`, { accept: "*/*" }], // what the proxy really sees of an RSC request
      [`/fa/products/${SLUG}`, { accept: "text/x-component" }],
      [`/fa/products/${SLUG}`, { ...HTML, rsc: "1" }],
      [`/fa/products/${SLUG}`, { ...HTML, "next-router-prefetch": "1", purpose: "prefetch" }],
      [`/fa/products/${SLUG}`, { ...HTML, "sec-purpose": "prefetch" }],
      [`/fa/products/${SLUG}`, {}],
      [`/fa/products/${SLUG}`, HTML, "POST"],
      [`/fa/products/${SLUG}`, HTML, "HEAD"],
    ];
    for (const [path, headers, method] of passes) {
      const response = await proxy(request(path, headers, method));
      expect(response.headers.get("x-middleware-rewrite"), path).toBeNull();
      expect([200, 307], path).toContain(response.status); // 307: an unlocalized path is redirected, never checked
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it("keeps the locale redirect for a product URL without a locale", async () => {
    const lookup = vi.fn(async () => true);
    const proxy = await loadWithLookup(lookup);
    const response = await proxy(request(`/products/${SLUG}`, { ...HTML, "accept-language": "en" }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/en/products/${SLUG}`);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("applies the preview gate first: no credentials, no lookup", async () => {
    const lookup = vi.fn(async () => true);
    const proxy = await loadWithLookup(lookup, previewEnv);
    const refused = await proxy(request(`/fa/products/${SLUG}`, HTML));
    expect(refused.status).toBe(401);
    expect(lookup).not.toHaveBeenCalled();

    const allowed = await proxy(request(`/fa/products/${SLUG}`, { ...HTML, authorization: GOOD }));
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(lookup).toHaveBeenCalledTimes(1);

    vi.mocked(lookup).mockResolvedValueOnce(false);
    const missing = await proxy(request(`/fa/products/nope`, { ...HTML, authorization: GOOD }));
    expect(missing.headers.get("x-middleware-rewrite")).toContain("/fa/product-not-found");
    expect(missing.headers.get("x-robots-tag")).toMatch(/noindex/);
  });
});
