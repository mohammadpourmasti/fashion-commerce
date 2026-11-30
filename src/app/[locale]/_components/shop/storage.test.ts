import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CartLine } from "@/modules/commerce";
import { demoShopCatalog } from "./demo-views";

const CART_KEY = "avenor.demo.cart";
const WISH_KEY = "avenor.demo.wishlist";
/** The products the demo pages pass in (built on the server in the app). */
const catalog = demoShopCatalog();
const blazer: CartLine = { productId: "w-blazer", color: "cream", size: "M", model: 0, quantity: 1 };
const large: CartLine = { ...blazer, size: "L" };

/** A stand-in for window.localStorage whose writes and reads can be made to fail. */
function fakeBrowser() {
  const data = new Map<string, string>();
  const state = { failWrites: false, failReads: false };
  const handlers = new Set<(event: { key: string | null }) => void>();
  const localStorage = {
    getItem(key: string) {
      if (state.failReads) throw new Error("SecurityError");
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (state.failWrites) throw new Error("QuotaExceededError");
      data.set(key, value);
    },
  };
  vi.stubGlobal("window", {
    localStorage,
    addEventListener: (_type: string, handler: (event: { key: string | null }) => void) => handlers.add(handler),
    removeEventListener: (_type: string, handler: (event: { key: string | null }) => void) => handlers.delete(handler),
  });
  const saved = (key: string): unknown => JSON.parse(data.get(key) ?? "null");
  return { data, state, handlers, saved };
}

/** A fresh copy of the module (its memory is module state) and the actions of its two hooks. */
async function loadHooks() {
  const { subscribe, useCart, useWishlist } = await import("./storage");
  let cart!: ReturnType<typeof useCart>;
  let wishlist!: ReturnType<typeof useWishlist>;
  // The actions need no mounted component; one server render is enough to obtain them.
  renderToString(
    createElement(function Probe() {
      cart = useCart(catalog);
      wishlist = useWishlist(catalog);
      return null;
    }),
  );
  return { cart, wishlist, subscribe };
}

beforeEach(() => {
  vi.resetModules();
});

describe("demo bag when saving fails", () => {
  it("keeps the newer bag instead of going back to the old saved value", async () => {
    const browser = fakeBrowser();
    const { cart } = await loadHooks();
    cart.add(blazer);

    browser.state.failWrites = true;
    expect(cart.add(large)).toMatchObject({ added: 1 });
    expect(browser.saved(CART_KEY)).toEqual([blazer]);

    // Each next step must start from the newer value held in memory.
    cart.setQuantity("w-blazer|cream|L|0", 4);
    expect(cart.add({ ...large, quantity: 9 })).toMatchObject({ added: 6, requested: 9 });

    browser.state.failWrites = false;
    cart.add({ ...blazer, size: "S" });
    expect(browser.saved(CART_KEY)).toEqual([blazer, { ...large, quantity: 10 }, { ...blazer, size: "S" }]);
  });

  it("keeps a removal that could not be saved", async () => {
    const browser = fakeBrowser();
    const { cart } = await loadHooks();
    cart.add(blazer);
    cart.add(large);

    browser.state.failWrites = true;
    cart.remove("w-blazer|cream|M|0");
    browser.state.failWrites = false;
    cart.setQuantity("w-blazer|cream|L|0", 2);
    expect(browser.saved(CART_KEY)).toEqual([{ ...large, quantity: 2 }]);
  });

  it("goes back to reading storage once a save succeeds", async () => {
    const browser = fakeBrowser();
    const { cart } = await loadHooks();
    browser.state.failWrites = true;
    cart.add(blazer);
    browser.state.failWrites = false;
    cart.add(blazer);
    expect(browser.saved(CART_KEY)).toEqual([{ ...blazer, quantity: 2 }]);

    browser.data.set(CART_KEY, JSON.stringify([large]));
    cart.add(large);
    expect(browser.saved(CART_KEY)).toEqual([{ ...large, quantity: 2 }]);
  });

  it("works from memory while both reading and writing are blocked", async () => {
    const browser = fakeBrowser();
    browser.state.failReads = true;
    browser.state.failWrites = true;
    const { cart } = await loadHooks();
    cart.add(blazer);
    expect(cart.add(blazer)).toMatchObject({ added: 1 });
    expect(cart.add({ ...blazer, quantity: 10 })).toMatchObject({ added: 8 });
  });
});

describe("demo wishlist when saving fails", () => {
  it("keeps the newer list and saves it when storage works again", async () => {
    const browser = fakeBrowser();
    const { wishlist } = await loadHooks();
    wishlist.toggle("w-blazer");

    browser.state.failWrites = true;
    wishlist.toggle("a-bag");
    wishlist.toggle("w-blazer");
    expect(browser.saved(WISH_KEY)).toEqual(["w-blazer"]);

    browser.state.failWrites = false;
    wishlist.toggle("w-dress");
    expect(browser.saved(WISH_KEY)).toEqual(["a-bag", "w-dress"]);
  });

  it("tracks each key separately", async () => {
    const browser = fakeBrowser();
    const { cart, wishlist } = await loadHooks();
    cart.add(blazer);
    browser.state.failWrites = true;
    cart.add(large);
    browser.state.failWrites = false;
    wishlist.toggle("a-bag");

    // Saving the wishlist must not make the bag read its stale saved copy.
    cart.add(blazer);
    expect(browser.saved(CART_KEY)).toEqual([{ ...blazer, quantity: 2 }, large]);
  });
});

describe("changes from another tab", () => {
  it("accepts the other tab's newer value after a failed save here", async () => {
    const browser = fakeBrowser();
    const { cart, subscribe } = await loadHooks();
    const notify = vi.fn();
    const unsubscribe = subscribe(notify);

    cart.add(blazer);
    browser.state.failWrites = true;
    cart.add(blazer);

    browser.data.set(CART_KEY, JSON.stringify([large]));
    for (const handler of browser.handlers) handler({ key: CART_KEY });
    expect(notify).toHaveBeenCalled();

    browser.state.failWrites = false;
    cart.add({ ...blazer, size: "S" });
    expect(browser.saved(CART_KEY)).toEqual([large, { ...blazer, size: "S" }]);

    unsubscribe();
    expect(browser.handlers.size).toBe(0);
  });

  it("keeps an unsaved bag when only another key changed", async () => {
    const browser = fakeBrowser();
    const { cart, subscribe } = await loadHooks();
    subscribe(() => {});
    cart.add(blazer);
    browser.state.failWrites = true;
    cart.add(large);
    for (const handler of browser.handlers) handler({ key: WISH_KEY });

    browser.state.failWrites = false;
    cart.add(blazer);
    expect(browser.saved(CART_KEY)).toEqual([{ ...blazer, quantity: 2 }, large]);
  });

  it("empties both memories when storage was cleared elsewhere", async () => {
    const browser = fakeBrowser();
    const { cart, wishlist, subscribe } = await loadHooks();
    subscribe(() => {});
    cart.add(blazer);
    wishlist.toggle("a-bag");

    browser.data.clear();
    for (const handler of browser.handlers) handler({ key: null });

    cart.add(large);
    wishlist.toggle("w-dress");
    expect(browser.saved(CART_KEY)).toEqual([large]);
    expect(browser.saved(WISH_KEY)).toEqual(["w-dress"]);
  });
});
