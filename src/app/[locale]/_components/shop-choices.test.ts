import { describe, expect, it } from "vitest";

import { chosenVariant, fitting, optionAvailable, picturesFor, priceOf, startingSelection, type ChoiceAxis, type ChoicePrice, type ChoiceStock, type ChoiceVariant } from "./shop-choices";

const color: ChoiceAxis = { id: "color", kind: "color", name: "Colour", values: [{ id: "red", label: "Red", swatchHex: "#c00" }, { id: "blue", label: "Blue", swatchHex: null }] };
const size: ChoiceAxis = { id: "size", kind: "size", name: "Size", values: [{ id: "s", label: "S", swatchHex: null }, { id: "m", label: "M", swatchHex: null }] };
const variants: ChoiceVariant[] = [
  { id: "red-s", valueIds: ["red", "s"] },
  { id: "red-m", valueIds: ["red", "m"] },
  { id: "blue-s", valueIds: ["blue", "s"] },
];
const price = (amountMinor: number, wasMinor: number | null = null): ChoicePrice => ({ amountMinor, wasMinor, discountName: wasMinor ? "Sale" : null });
const prices: Record<string, ChoicePrice | undefined> = { "red-s": price(20_000_000), "red-m": price(30_000_000), "blue-s": price(25_000_000, 30_000_000) };
const stock: Record<string, ChoiceStock | undefined> = { "red-s": { state: "in_stock" }, "red-m": { state: "out" }, "blue-s": { state: "low", left: 2 } };

describe("shop choices", () => {
  it("starts with the first colour and a choice that has one value, and leaves sizes open", () => {
    expect(startingSelection([color, size])).toEqual({ color: "red" });
    expect(startingSelection([color, { ...size, values: [size.values[0]!] }])).toEqual({ color: "red", size: "s" });
    expect(startingSelection([])).toEqual({});
  });

  it("finds the combinations that fit the picks so far", () => {
    expect(fitting(variants, { color: "red" }).map((v) => v.id)).toEqual(["red-s", "red-m"]);
    expect(fitting(variants, { color: "red", size: "m" }).map((v) => v.id)).toEqual(["red-m"]);
    expect(fitting(variants, { color: "blue", size: "m" })).toEqual([]);
    expect(fitting(variants, {}).length).toBe(3);
  });

  it("names a combination only when every choice is picked and it exists", () => {
    expect(chosenVariant([color, size], variants, { color: "red" })).toBeNull();
    expect(chosenVariant([color, size], variants, { color: "red", size: "s" })?.id).toBe("red-s");
    expect(chosenVariant([color, size], variants, { color: "blue", size: "m" })).toBeNull();
  });

  it("is the one combination of a product with no choices", () => {
    expect(chosenVariant([], [{ id: "only", valueIds: [] }], {})?.id).toBe("only");
  });

  it("marks an option sold out when nothing that fits it can be bought", () => {
    expect(optionAvailable("size", "m", variants, { color: "red" }, prices, stock)).toBe(false); // red M is out
    expect(optionAvailable("size", "s", variants, { color: "red" }, prices, stock)).toBe(true);
    expect(optionAvailable("size", "m", variants, { color: "blue" }, prices, stock)).toBe(false); // no blue M at all
    expect(optionAvailable("color", "blue", variants, {}, prices, stock)).toBe(true);
  });

  it("does not offer a combination without a price, or one that was never counted", () => {
    expect(optionAvailable("size", "s", variants, { color: "red" }, { "red-m": price(1) }, stock)).toBe(false);
    expect(optionAvailable("size", "s", variants, { color: "red" }, prices, {})).toBe(false);
  });

  it("prices a set of combinations from the cheapest, and says when others cost more", () => {
    expect(priceOf(variants, prices)).toEqual({ price: prices["red-s"], isRange: true });
    expect(priceOf([variants[0]!], prices)).toEqual({ price: prices["red-s"], isRange: false });
    expect(priceOf(variants, {})).toBeNull();
  });

  it("shows the pictures of the picked colour and those of every colour, or all when none fit", () => {
    const images = [
      { id: "1", colorValueId: null },
      { id: "2", colorValueId: "red" },
      { id: "3", colorValueId: "blue" },
    ];
    expect(picturesFor(images, "red").map((i) => i.id)).toEqual(["1", "2"]);
    expect(picturesFor(images, "blue").map((i) => i.id)).toEqual(["1", "3"]);
    expect(picturesFor([{ id: "3", colorValueId: "blue" }], "red").map((i) => i.id)).toEqual(["3"]);
    expect(picturesFor([], "red")).toEqual([]);
  });
});
