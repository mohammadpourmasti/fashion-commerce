import type { NextRequest } from "next/server";

/**
 * True only when the browser is really opening a page: a `GET` that wants HTML. Client navigations
 * (RSC), router prefetches and speculative browser prefetches are not.
 *
 * Next.js strips its Flight headers and `_rsc` before the proxy sees a request, so `Accept` is
 * what tells them apart there: the router's own requests send a wildcard. The Flight markers are
 * checked anyway, in case a request reaches this function with them.
 */
export function isPageRequest({ method, headers, nextUrl }: NextRequest): boolean {
  if (method !== "GET") return false;
  if (nextUrl.searchParams.has("_rsc") || headers.has("rsc") || headers.has("next-router-prefetch")) return false;
  if (!(headers.get("accept") ?? "").includes("text/html")) return false;
  return !/prefetch/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`);
}
