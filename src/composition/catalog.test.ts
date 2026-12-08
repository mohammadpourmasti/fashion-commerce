import { describe, expect, it } from "vitest";

import { parseKey } from "@/modules/catalog";

import { keyFromName, mergeNames, moveOne, type CatalogKeyKind } from "./catalog";

const fixed = () => "a1b2c3";
const kinds: CatalogKeyKind[] = ["category", "brand", "attribute", "value"];

describe("keys made from names", () => {
  it.each([
    ["Women's coats", "category", "women-s-coats-a1b2c3"],
    ["کت و دامن", "category", "c-a1b2c3"],
    ["Colour", "attribute", "colour_a1b2c3"],
    ["38", "value", "v-38-a1b2c3"],
    ["   ", "brand", "b-a1b2c3"],
  ] as const)("%s as a %s gives %s", (name, kind, expected) => {
    const key = keyFromName(kind, name, fixed);
    expect(key).toBe(expected);
  });

  it.each(kinds)("always gives a valid %s key, whatever the name", (kind) => {
    for (const name of ["Ava tailored blazer", "پالتو کمربنددار رها", "۱۲۳", "XL", "!!!", "a".repeat(300), ""]) {
      const key = keyFromName(kind, name);
      expect(parseKey(kind, key), `${kind}: ${name} -> ${key}`).toEqual({ ok: true, value: key });
    }
  });

  it("gives two items with the same name different keys", () => {
    expect(keyFromName("brand", "Avenoor")).not.toBe(keyFromName("brand", "Avenoor"));
  });
});

describe("names from a form", () => {
  const stored = [
    { locale: "fa", name: "پالتو", slug: "palto", description: "توضیح", seoTitle: "عنوان", seoDescription: null },
    { locale: "en", name: "Coats", slug: "coats", description: "About", seoTitle: null, seoDescription: "Search" },
  ];

  it("keeps each language's web address, description and search texts on a rename", () => {
    expect(mergeNames({ fa: " پالتوها ", en: "Outerwear" }, stored)).toEqual([
      { ...stored[0], name: "پالتوها" },
      { ...stored[1], name: "Outerwear" },
    ]);
  });

  it("drops the English translation when the English name is cleared", () => {
    expect(mergeNames({ fa: "پالتو", en: "  " }, stored)).toEqual([{ ...stored[0], name: "پالتو" }]);
  });

  it("sends a new item's names alone, so the catalog makes the web address from them", () => {
    expect(mergeNames({ fa: "کیف", en: "Bags" })).toEqual([
      { locale: "fa", name: "کیف" },
      { locale: "en", name: "Bags" },
    ]);
  });

  it("always sends Persian, even empty, so the catalog can say it is required", () => {
    expect(mergeNames({ fa: "", en: "Bags" })).toEqual([
      { locale: "fa", name: "" },
      { locale: "en", name: "Bags" },
    ]);
  });
});

describe("moving one item", () => {
  const list = ["a", "b", "c"];
  it.each([
    [1, "up", ["b", "a", "c"]],
    [1, "down", ["a", "c", "b"]],
    [0, "up", list],
    [2, "down", list],
    [1, "sideways", list],
    [-1, "down", list],
    [5, "up", list],
  ] as const)("item %i %s gives %j", (index, direction, expected) => {
    expect(moveOne(list, index, direction)).toEqual(expected);
  });
});
