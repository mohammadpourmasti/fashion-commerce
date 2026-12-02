import { notFound } from "next/navigation";

/**
 * Rewrite target of the proxy for product URLs that do not exist (ADR-035). It prerenders as a
 * `notFound()` interrupt, which keeps its status, so the response is a real HTTP 404 (with the
 * localized not-found page and `noindex`) while the address bar still shows the requested URL.
 * Reaching it directly also answers 404.
 */
export default function ProductNotFound(): never {
  notFound();
}
