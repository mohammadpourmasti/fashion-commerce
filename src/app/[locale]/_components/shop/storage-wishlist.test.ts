import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { demoShopCatalog } from "./demo-views";

const WISH_KEY = "avenor.demo.wishlist";

/** The hook's actions, running against a stored wishlist. */
async function loadWishlist(stored: unknown) {
  const data = new Map([[WISH_KEY, JSON.stringify(stored)]]);
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    },
  });
  const { useWishlist } = await import("./storage");
  let wishlist!: ReturnType<typeof useWishlist>;
  renderToString(
    createElement(function Probe() {
      wishlist = useWishlist(demoShopCatalog());
      return null;
    }),
  );
  return { toggle: wishlist.toggle, saved: (): unknown => JSON.parse(data.get(WISH_KEY) ?? "null") };
}

beforeEach(() => {
  vi.resetModules();
});

describe("stored demo wishlist", () => {
  it("keeps each id once, in the order of first appearance", async () => {
    const { toggle, saved } = await loadWishlist(["a-bag", "w-blazer", "a-bag", "w-coat", "w-blazer", "a-bag"]);
    toggle("w-dress");
    expect(saved()).toEqual(["a-bag", "w-blazer", "w-coat", "w-dress"]);
  });

  it("leaves out empty, unknown and non-text entries", async () => {
    const { toggle, saved } = await loadWishlist(["", "   ", " a-bag", "nope", null, 5, true, {}, ["w-coat"], "w-blazer"]);
    toggle("w-dress");
    expect(saved()).toEqual(["w-blazer", "w-dress"]);
  });

  it("removes a repeated id completely with one toggle", async () => {
    const { toggle, saved } = await loadWishlist(["a-bag", "w-blazer", "a-bag"]);
    toggle("a-bag");
    expect(saved()).toEqual(["w-blazer"]);
  });

  it("treats a stored value that is not a list as empty", async () => {
    const { toggle, saved } = await loadWishlist({ id: "a-bag" });
    toggle("w-dress");
    expect(saved()).toEqual(["w-dress"]);
  });
});
