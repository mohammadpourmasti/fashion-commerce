import { describe, expect, it } from "vitest";

import type { PriceQuote } from "@/modules/commerce";
import type { Availability } from "@/modules/inventory";

import { summarizeOffer } from "./shop-offers";

const quote = (amountMinor: number, wasMinor: number | null = null, discountName: string | null = null): PriceQuote => ({ amountMinor, wasMinor, discountName });
const quotes = (entries: Record<string, PriceQuote>) => new Map(Object.entries(entries));
const stock = (entries: Record<string, Availability["state"]>) => new Map(Object.entries(entries).map(([id, state]): [string, Availability] => [id, state === "low" ? { state, left: 2 } : { state }]));

describe("summarizeOffer", () => {
  it("is null when no combination has a price", () => {
    expect(summarizeOffer(["a", "b"], quotes({}), stock({ a: "in_stock" }))).toBeNull();
    expect(summarizeOffer([], quotes({}), stock({}))).toBeNull();
  });

  it("names one price, without 'from', when every combination costs the same", () => {
    const offer = summarizeOffer(["a", "b"], quotes({ a: quote(48_500_000), b: quote(48_500_000) }), stock({ a: "in_stock", b: "low" }));
    expect(offer).toEqual({ fromMinor: 48_500_000, isRange: false, wasMinor: null, discountName: null, soldOut: false });
  });

  it("says 'from' the cheapest combination that is in stock", () => {
    const offer = summarizeOffer(["a", "b", "c"], quotes({ a: quote(20_000_000), b: quote(30_000_000), c: quote(40_000_000) }), stock({ a: "out", b: "in_stock", c: "in_stock" }));
    expect(offer).toMatchObject({ fromMinor: 30_000_000, isRange: true, soldOut: false });
  });

  it("carries the discount of the combination it names", () => {
    const offer = summarizeOffer(["a"], quotes({ a: quote(43_650_000, 48_500_000, "Winter") }), stock({ a: "in_stock" }));
    expect(offer).toMatchObject({ fromMinor: 43_650_000, wasMinor: 48_500_000, discountName: "Winter" });
  });

  it("is sold out, at the cheapest price, when every priced combination is out of stock", () => {
    const offer = summarizeOffer(["a", "b"], quotes({ a: quote(30_000_000), b: quote(20_000_000) }), stock({ a: "out", b: "out" }));
    expect(offer).toMatchObject({ fromMinor: 20_000_000, soldOut: true, isRange: true });
  });

  it("treats a combination that was never counted as out of stock, and ignores one without a price", () => {
    const offer = summarizeOffer(["a", "b"], quotes({ a: quote(30_000_000) }), stock({ b: "in_stock" }));
    expect(offer).toMatchObject({ fromMinor: 30_000_000, soldOut: true, isRange: false });
  });
});
