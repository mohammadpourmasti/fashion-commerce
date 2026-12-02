import { NextResponse, type NextRequest } from "next/server";

import { getServerEnv } from "@/config/env";
import { enforcePreviewGate, previewRobots, withNoIndex } from "@/shared/http/preview-gate";
import { isPageRequest } from "@/shared/http/page-request";
import { productExists } from "@/shared/http/product-exists";
import { productNotFoundPath, productTarget, productUnavailable, productVerdict } from "@/shared/http/product-route";
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/shared/i18n/config";

/**
 * Three jobs, in this order (ADR-032):
 *
 * 1. Preview gate. When APP_ENV=preview every request, with no exception, needs the Basic Auth
 *    credentials, and every response carries `X-Robots-Tag: noindex`. This is the application's
 *    own layer; the reverse proxy in front of a preview deployment is the primary one and the
 *    application must not be reachable except through it. In any other environment the gate is
 *    inert (and preview settings refuse to boot, see src/config/app-env.ts).
 * 2. Locale routing: every page lives under /{locale}. Requests without a locale prefix are
 *    redirected using, in order: the saved cookie, the Accept-Language header, then the default
 *    locale (fa). Only really opening a page saves its locale (ADR-038). RSC navigations and
 *    prefetches never do: a prefetch of the previous language can be sent after the visitor has
 *    chosen another one. The language switcher therefore loads a full page.
 *
 * 3. Product existence (ADR-035). Only a real HTML `GET` of `/{locale}/products/{slug}` is checked
 *    against the catalog, before the page renders: a missing product is rewritten to a static
 *    route that answers a real 404, and a lookup that fails or times out answers 503 (never
 *    cached, never "fail open"). RSC, prefetch and every other request pass with no query.
 *
 * There is deliberately no `matcher`: the proxy runs on every request, including `_next/static`,
 * `_next/image`, `public/` files and API routes, because the preview gate must cover all of
 * them. Locale routing skips those paths itself.
 */

function preferredLocale(request: NextRequest): Locale {
  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (cookie && isLocale(cookie)) return cookie;

  const header = request.headers.get("accept-language") ?? "";
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag = "", q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0] ?? "", q: q ? Number(q) : 1 };
    })
    .filter((entry) => entry.lang && !Number.isNaN(entry.q))
    .sort((a, b) => b.q - a.q);

  return ranked.map((entry) => entry.lang).find(isLocale) ?? defaultLocale;
}

/** Next internals, API routes and any path with a file extension are not localized. */
function isLocalized(pathname: string): boolean {
  return !(pathname.startsWith("/_next/") || pathname.startsWith("/api/") || pathname.includes("."));
}

function routeLocale(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (!isLocalized(pathname)) return NextResponse.next();

  const first = pathname.split("/")[1] ?? "";
  if (isLocale(first)) {
    const response = NextResponse.next();
    if (isPageRequest(request) && request.cookies.get(LOCALE_COOKIE)?.value !== first) {
      response.cookies.set(LOCALE_COOKIE, first, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }
    return response;
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${preferredLocale(request)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

/** Locale routing, then (product pages only) the existence check. */
function handle(request: NextRequest): NextResponse | Promise<NextResponse> {
  const located = routeLocale(request);
  const target = productTarget(request);
  if (!target) return located;

  return productVerdict(target.slug, productExists).then((verdict) => {
    if (verdict === "exists") return located;
    if (verdict === "unavailable") return productUnavailable(target.locale);
    const url = request.nextUrl.clone();
    url.pathname = productNotFoundPath(target.locale);
    url.search = "";
    const rewritten = NextResponse.rewrite(url);
    for (const cookie of located.cookies.getAll()) rewritten.cookies.set(cookie);
    return rewritten;
  });
}

export function proxy(request: NextRequest): NextResponse | Promise<NextResponse> {
  const env = getServerEnv();
  if (env.APP_ENV !== "preview") return handle(request);

  const refused = enforcePreviewGate(request, { user: env.PREVIEW_BASIC_AUTH_USER, password: env.PREVIEW_BASIC_AUTH_PASSWORD });
  if (refused) return refused;
  if (request.nextUrl.pathname === "/robots.txt") return previewRobots();
  const response = handle(request);
  return response instanceof Promise ? response.then(withNoIndex) : withNoIndex(response);
}
