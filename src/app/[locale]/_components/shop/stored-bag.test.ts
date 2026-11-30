import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as BrowserStore from "./browser-store";
import { parseCartAgainst, parseStoredIds, parseStoredLines, type CartCatalog, type StoredCartLine } from "@/shared/cart/cart-lines";

const CART_KEY = "avenor.demo.cart";
const WISH_KEY = "avenor.demo.wishlist";
// Made-up products that exist in no catalogue of the shop.
const kept: StoredCartLine = { productId: "unknown-1", color: "teal", size: "Q", model: 0, quantity: 2 };
const added: StoredCartLine = { productId: "unknown-2", color: "teal", size: "Q", model: 1, quantity: 1 };

/** A browser whose storage already holds a bag and a wishlist, and the actions of both hooks. */
async function load(parsers: { cart: (value: unknown) => StoredCartLine[]; wishlist?: (value: unknown) => string[] }) {
  const data = new Map([
    [CART_KEY, JSON.stringify([kept, { productId: 5 }])],
    [WISH_KEY, JSON.stringify(["unknown-1", 7, "unknown-1"])],
  ]);
  vi.stubGlobal("window", {
    localStorage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) },
  });
  const { useStoredCart, useStoredWishlist } = await import("./stored-bag");
  let cart!: ReturnType<typeof useStoredCart<StoredCartLine>>;
  let wishlist!: ReturnType<typeof useStoredWishlist>;
  renderToString(
    createElement(function Probe() {
      cart = useStoredCart(parsers.cart);
      wishlist = useStoredWishlist(parsers.wishlist);
      return null;
    }),
  );
  return { cart, wishlist, saved: (key: string): unknown => JSON.parse(data.get(key) ?? "null") };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.doUnmock("./browser-store");
  vi.unstubAllGlobals();
});

describe("bag and wishlist storage without a catalogue", () => {
  it("keeps saved lines of products it cannot check when the bag changes", async () => {
    const { cart, saved } = await load({ cart: parseStoredLines });
    expect(cart.add(added)).toMatchObject({ added: 1, requested: 1 });
    expect(saved(CART_KEY)).toEqual([kept, added]);

    cart.setQuantity("unknown-1|teal|Q|0", 4);
    cart.remove("unknown-2|teal|Q|1");
    expect(saved(CART_KEY)).toEqual([{ ...kept, quantity: 4 }]);
  });

  it("keeps saved ids it cannot check when the wishlist changes", async () => {
    const { wishlist, saved } = await load({ cart: parseStoredLines });
    wishlist.toggle("unknown-2");
    expect(saved(WISH_KEY)).toEqual(["unknown-1", "unknown-2"]);
    wishlist.toggle("unknown-1");
    expect(saved(WISH_KEY)).toEqual(["unknown-2"]);
  });
});

describe("bag and wishlist storage with a catalogue", () => {
  it("drops, on the next change, only what the given catalogue does not have", async () => {
    const onlyAdded: CartCatalog = (id) => (id === "unknown-2" ? { colors: ["teal"], sizes: ["Q"], modelCount: 2, unitPriceMinor: 100 } : undefined);
    const { cart, wishlist, saved } = await load({
      cart: (value) => parseCartAgainst(value, onlyAdded),
      wishlist: (value) => parseStoredIds(value).filter((id) => id === "unknown-2"),
    });
    expect(cart.lines).toBeNull();
    cart.add(added);
    expect(saved(CART_KEY)).toEqual([added]);
    wishlist.toggle("unknown-2");
    expect(saved(WISH_KEY)).toEqual(["unknown-2"]);
  });
});

describe("what the hooks show once the browser has been read", () => {
  it("is exactly what the given parser makes of the stored value", async () => {
    const stored = JSON.stringify([kept, { productId: 5 }, kept]);
    // Only the React subscription is replaced (a server render never reads the browser snapshot).
    vi.doMock("./browser-store", async (original) => ({ ...(await original<typeof BrowserStore>()), useStored: () => stored }));
    const { useStoredCart, useStoredWishlist } = await import("./stored-bag");
    let lines: StoredCartLine[] | null = null;
    let ids: string[] | null = null;
    renderToString(
      createElement(function Probe() {
        lines = useStoredCart(parseStoredLines).lines;
        ids = useStoredWishlist().ids;
        return null;
      }),
    );
    expect(lines).toEqual(parseStoredLines(JSON.parse(stored)));
    expect(lines).toEqual([{ ...kept, quantity: 4 }]);
    // The same text read as a wishlist holds no ids.
    expect(ids).toEqual([]);
  });
});
