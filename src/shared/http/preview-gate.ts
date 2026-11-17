import { NextResponse, type NextRequest } from "next/server";

import { verifyBasicAuth, type BasicCredentials } from "./basic-auth";

/**
 * The private-preview gate (ADR-032). In a preview deployment every request must carry the
 * Basic Auth credentials: pages, API routes, static assets, images and `robots.txt` alike. Every
 * response, including the refusal, tells crawlers not to index or archive anything.
 */

export const NOINDEX_VALUE = "noindex, nofollow, noarchive, nosnippet, noimageindex";

/** Adds the crawler directives to a response. */
export function withNoIndex<T extends NextResponse>(response: T): T {
  response.headers.set("X-Robots-Tag", NOINDEX_VALUE);
  return response;
}

/** 401 with a Basic challenge; never cached. */
export function previewChallenge(): NextResponse {
  return withNoIndex(
    new NextResponse("Authentication required", {
      status: 401,
      headers: {
        "WWW-Authenticate": 'Basic realm="Preview", charset="UTF-8"',
        "Cache-Control": "private, no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    }),
  );
}

/** The refusal to use when the preview is misconfigured (credentials missing): fail closed. */
export function previewUnavailable(): NextResponse {
  return withNoIndex(
    new NextResponse("Preview unavailable", {
      status: 503,
      headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" },
    }),
  );
}

/** A refusal response when the request is not authorized, or null when it may continue. */
export function enforcePreviewGate(request: NextRequest, credentials: Partial<BasicCredentials>): NextResponse | null {
  if (!credentials.user || !credentials.password) return previewUnavailable();
  return verifyBasicAuth(request.headers.get("authorization"), { user: credentials.user, password: credentials.password }) ? null : previewChallenge();
}

/** `robots.txt` for a preview: nothing may be crawled. Served only after authentication. */
export function previewRobots(): NextResponse {
  return withNoIndex(new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } }));
}
