import type { ProductCard, StorefrontProduct } from "@/modules/catalog";
import type { PriceQuote } from "@/modules/commerce";
import type { Availability } from "@/modules/inventory";

import { getShopPrices, getShopStock } from "./store";

/**
 * What the shop shows about a product's price and stock (ADR-045): plain values, ready for a card or
 * a product page. Reads go through the public price and stock services, never through the panel's.
 */

/** One line for a card: the cheapest combination that can be bought. */
export interface CardOffer {
  readonly fromMinor: number;
  /** True when other combinations cost more, so the card says "from". */
  readonly isRange: boolean;
  /** What the cheapest combination cost before its discount (or its earlier price); null when nothing is crossed out. */
  readonly wasMinor: number | null;
  readonly discountName: string | null;
  /** Every priced combination is out of stock. */
  readonly soldOut: boolean;
}

/**
 * The card's price line, or null when no combination has a price. It names the cheapest combination
 * that is in stock; when none is, it names the cheapest of all and says sold out.
 */
export function summarizeOffer(variantIds: readonly string[], quotes: ReadonlyMap<string, PriceQuote>, stock: ReadonlyMap<string, Availability>): CardOffer | null {
  const priced = variantIds.flatMap((id) => {
    const quote = quotes.get(id);
    return quote ? [{ quote, out: (stock.get(id) ?? { state: "out" }).state === "out" }] : [];
  });
  if (priced.length === 0) return null;
  const soldOut = priced.every((p) => p.out);
  const considered = soldOut ? priced : priced.filter((p) => !p.out);
  const cheapest = considered.reduce((best, p) => (p.quote.amountMinor < best.quote.amountMinor ? p : best));
  return {
    fromMinor: cheapest.quote.amountMinor,
    isRange: considered.some((p) => p.quote.amountMinor !== cheapest.quote.amountMinor),
    wasMinor: cheapest.quote.wasMinor,
    discountName: cheapest.quote.discountName,
    soldOut,
  };
}

/** The price line of each card, by product id; a product without a priced combination is left out. */
export async function loadCardOffers(cards: readonly ProductCard[]): Promise<Map<string, CardOffer>> {
  const variantIds = cards.flatMap((c) => c.variantIds);
  const [quotes, stock] = await Promise.all([
    getShopPrices().quote(cards.map((c) => ({ productId: c.id, categoryIds: c.categoryIds, variantIds: c.variantIds }))),
    getShopStock().availability(variantIds),
  ]);
  const offers = new Map<string, CardOffer>();
  for (const card of cards) {
    const offer = summarizeOffer(card.variantIds, quotes, stock);
    if (offer) offers.set(card.id, offer);
  }
  return offers;
}

/** The price and stock of every combination of one product, keyed by combination id; safe to hand to a browser component. */
export interface ProductOffers {
  readonly quotes: Readonly<Record<string, PriceQuote>>;
  readonly availability: Readonly<Record<string, Availability>>;
}

export async function loadProductOffers(product: StorefrontProduct): Promise<ProductOffers> {
  const variantIds = product.variants.map((v) => v.id);
  const [quotes, stock] = await Promise.all([
    getShopPrices().quote([{ productId: product.id, categoryIds: product.categoryIds, variantIds }]),
    getShopStock().availability(variantIds),
  ]);
  return { quotes: Object.fromEntries(quotes), availability: Object.fromEntries(stock) };
}
