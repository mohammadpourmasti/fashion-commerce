import { NextResponse, type NextRequest } from "next/server";

import { dictionaries } from "@/shared/i18n/dictionaries";
import { isLocale, localeMeta, locales, type Locale } from "@/shared/i18n/config";

/**
 * Proxy support for `/{locale}/products/{slug}` (ADR-035). With Cache Components the page streams
 * from behind a Suspense shell, so only the proxy can still change the status code: it checks that
 * the product exists before the page renders. Nothing here runs a query for any other request.
 */

/** Hard ceiling for the whole lookup (pool acquire + query); the pool's own timeouts are 400 ms each. */
export const PRODUCT_LOOKUP_DEADLINE_MS = 500;

const PRODUCT_PATH = new RegExp(`^/(${locales.join("|")})/products/([^/]+)/?$`);

export type ProductTarget = { locale: Locale; slug: string | null };

/**
 * The product a request is asking for, or null when this request must pass without any lookup:
 * only a real `GET` of the exact product path that wants an HTML document qualifies. RSC payloads
 * (`?_rsc=`, `Accept: text/x-component`) and speculative prefetches never do. A slug that is not
 * valid percent-encoding is reported as `slug: null`: it cannot exist, and needs no query.
 */
export function productTarget(request: NextRequest): ProductTarget | null {
  if (request.method !== "GET") return null;
  const match = PRODUCT_PATH.exec(request.nextUrl.pathname);
  const locale = match?.[1];
  const raw = match?.[2];
  if (!locale || !raw || !isLocale(locale)) return null;

  const { headers, nextUrl } = request;
  // Next.js strips its Flight headers before the proxy sees them, but check anyway: skipping is always safe.
  if (nextUrl.searchParams.has("_rsc") || headers.has("rsc") || headers.has("next-router-prefetch")) return null;
  if (!(headers.get("accept") ?? "").includes("text/html")) return null;
  if (/prefetch/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`)) return null;

  try {
    return { locale, slug: decodeURIComponent(raw) };
  } catch {
    return { locale, slug: null };
  }
}

export type ProductVerdict = "exists" | "missing" | "unavailable";

/** The error to log: its class and code only, never a message (it can name hosts or relations). */
function describe(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? `${error.name} ${code}` : error.name;
  }
  return "unknown error";
}

/**
 * exists -> continue; missing -> 404; any failure (database not configured, unreachable, error,
 * deadline) -> unavailable -> 503. It never fails open: an unverified product is neither shown nor
 * declared missing.
 */
export async function productVerdict(slug: string | null, lookup: (slug: string) => Promise<boolean>): Promise<ProductVerdict> {
  if (slug === null) return "missing";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("product lookup deadline exceeded")), PRODUCT_LOOKUP_DEADLINE_MS);
    });
    return (await Promise.race([lookup(slug), deadline])) ? "exists" : "missing";
  } catch (error) {
    console.error("[proxy] product lookup failed:", describe(error));
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

/** Rewrite target for unknown products: a static route that calls `notFound()` (a real 404). */
export function productNotFoundPath(locale: Locale): string {
  return `/${locale}/product-not-found`;
}

/** 503 for "could not verify": localized, never cacheable, with a retry hint. */
export function productUnavailable(locale: Locale): NextResponse {
  const { dir } = localeMeta[locale];
  const copy = dictionaries[locale].errors;
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${copy.errorTitle}</title></head><body style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>${copy.errorTitle}</h1><p>${copy.errorBody}</p></body></html>`;
  return new NextResponse(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": "5",
    },
  });
}
