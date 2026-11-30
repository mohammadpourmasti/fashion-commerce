import { describe, expect, it } from "vitest";

import { MAX_QUERY_LENGTH, searchByWordPrefix } from "./search-text";

const items = ["Women raincoat", "Kids’ rain-boots", "كيف يقه‌دار ۱۲"];
const find = (query: string) => searchByWordPrefix(items, query, (text) => text);

describe("word-prefix search over any items", () => {
  it("matches from the start of each word, in the given order", () => {
    expect(find("rain")).toEqual([items[0], items[1]]);
    expect(find("men")).toEqual([]);
    expect(find("kids boot")).toEqual([items[1]]);
  });

  it("reads Persian spellings, digits and half-spaces the same way", () => {
    expect(find("کیف یقهدار 12")).toEqual([items[2]]);
    expect(find("دار")).toEqual([items[2]]);
  });

  it("matches nothing for an empty query and ignores text past the length limit", () => {
    expect(find("  ")).toEqual([]);
    expect(find("rain" + " ".repeat(MAX_QUERY_LENGTH) + "missing")).toEqual([items[0], items[1]]);
  });
});
