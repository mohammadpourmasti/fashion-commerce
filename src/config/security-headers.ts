/**
 * Response headers of the admin (ADR-037). Pure and free of `@/` imports: next.config.ts loads it.
 *
 * The policy has no nonce, so it must allow the inline scripts Next.js streams its data with. It
 * therefore does not stop an injected inline script; React's escaping is the defence there. It
 * does stop framing, foreign scripts, plugins, a changed base URL, and forms or requests that send
 * data to another site. A nonce needs the proxy and is a follow-up recorded in ADR-037.
 */

/** Matches /fa/admin, /en/admin and everything below them. */
export const ADMIN_HEADERS_SOURCE = "/:locale(fa|en)/admin/:path*";

export interface ResponseHeader {
  readonly key: string;
  readonly value: string;
}

export function adminSecurityHeaders({ development }: { readonly development: boolean }): ResponseHeader[] {
  const policy = [
    "default-src 'self'",
    // React uses eval only for its development error overlays.
    `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: policy },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Not "no-referrer": that can make browsers send "Origin: null", which the CSRF check refuses.
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ];
}
