import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CartLine } from "@/modules/commerce";
import { cartCount, type StoredCartLine } from "@/shared/cart/cart-lines";
import type * as BrowserStore from "./browser-store";
import { demoShopCatalog } from "./demo-views";

const CART_KEY = "avenor.demo.cart";
const WISH_KEY = "avenor.demo.wishlist";
const blazer: CartLine = { productId: "w-blazer", color: "cream", size: "M", model: 0, quantity: 1 };
const large: CartLine = { ...blazer, size: "L" };
/** The products the demo pages pass in (built on the server in the app). */
const catalog = demoShopCatalog();

/** A browser with the given stored values; writes can be made to fail. */
function fakeBrowser(stored: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(stored).map(([k, v]) => [k, JSON.stringify(v)]));
  const state = { failWrites: false };
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (state.failWrites) throw new Error("QuotaExceededError");
        data.set(key, value);
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  return { state, saved: (key: string): unknown => JSON.parse(data.get(key) ?? "null") };
}

/**
 * Fresh modules in which `useStored` answers like a hydrated browser (or like the server before
 * hydration, when `hydrated` is false). Everything else is the real code.
 */
async function load({ hydrated = true } = {}) {
  vi.doMock("./browser-store", async (original) => {
    const real = await original<typeof BrowserStore>();
    return { ...real, useStored: (key: string) => (hydrated ? real.read(key) : null) };
  });
  const [{ BagCount }, { WishButton }, { useCart, useWishlist }] = await Promise.all([import("./bag-count"), import("./wish-button"), import("./storage")]);
  /** One render of the header count, the bag page's lines, the wishlist page's ids and one heart button. */
  const view = (heartFor = "w-blazer") => {
    let lines: StoredCartLine[] | null = null;
    let ids: string[] | null = null;
    let heart!: ReactElement<{ "aria-pressed": boolean; onClick: () => void }>;
    const html = renderToString(
      createElement(function Probe() {
        lines = useCart(catalog).lines;
        ids = useWishlist(catalog).ids;
        heart = WishButton({ id: heartFor, name: "Blazer", save: "Save", unsave: "Unsave" }) as typeof heart;
        return createElement(BagCount, { intl: "en-US" });
      }),
    );
    const header = Number(/>(\d+)<\/span>/.exec(html)?.[1]);
    return { header, lines: lines as StoredCartLine[] | null, ids: ids as string[] | null, pressed: heart.props["aria-pressed"], click: () => heart.props.onClick() };
  };
  return { view, actions: () => {
    let cart!: ReturnType<typeof useCart>;
    renderToString(createElement(function Probe() { cart = useCart(catalog); return null; }));
    return cart;
  } };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.doUnmock("./browser-store");
  vi.unstubAllGlobals();
});

describe("header count and bag page", () => {
  /** The bag page shows each line with its quantity; the header shows those quantities added up. */
  const visiblePieces = (lines: StoredCartLine[] | null) => (lines === null ? 0 : cartCount(lines));

  it("agree through adding, changing, merging and removing", async () => {
    fakeBrowser();
    const { view, actions } = await load();
    const cart = actions();
    const steps = [
      () => cart.add(blazer),
      () => cart.add({ ...blazer, quantity: 3 }),
      () => cart.add(large),
      () => cart.setQuantity("w-blazer|cream|L|0", 6),
      () => cart.add({ ...large, quantity: 9 }),
      () => cart.remove("w-blazer|cream|M|0"),
      () => cart.remove("w-blazer|cream|L|0"),
    ];
    for (const step of steps) {
      step();
      const { header, lines } = view();
      expect(header).toBe(visiblePieces(lines));
    }
    expect(view().header).toBe(0);
  });

  it("agree while the browser refuses to save", async () => {
    const browser = fakeBrowser();
    const { view, actions } = await load();
    const cart = actions();
    cart.add(blazer);
    browser.state.failWrites = true;
    cart.add({ ...large, quantity: 2 });
    const { header, lines } = view();
    expect(header).toBe(3);
    expect(header).toBe(visiblePieces(lines));
  });

  it("agree on a bag another tab or an older visit saved with repeated choices", async () => {
    fakeBrowser({ [CART_KEY]: [blazer, large, { ...blazer, quantity: 9 }, "junk", { productId: 4 }] });
    const { view } = await load();
    const { header, lines } = view();
    expect(header).toBe(11);
    expect(header).toBe(visiblePieces(lines));
  });

  it("show nothing before the browser is read", async () => {
    fakeBrowser({ [CART_KEY]: [blazer], [WISH_KEY]: ["w-blazer"] });
    const { view } = await load({ hydrated: false });
    expect(view()).toMatchObject({ header: 0, lines: null, ids: null, pressed: false });
  });

  it("differ only for stored lines the catalogue rejects, which the shop never saves", async () => {
    // Recorded here so a later change to either side is a decision, not an accident.
    fakeBrowser({ [CART_KEY]: [blazer, { ...blazer, productId: "removed-product" }, { ...blazer, color: "not-a-colour" }] });
    const { view } = await load();
    const { header, lines } = view();
    expect(visiblePieces(lines)).toBe(1);
    expect(header).toBe(3);
  });
});

describe("heart button without the catalogue", () => {
  it("shows whether this product is saved", async () => {
    fakeBrowser({ [WISH_KEY]: ["a-bag", "w-blazer"] });
    const { view } = await load();
    expect(view("w-blazer").pressed).toBe(true);
    expect(view("w-dress").pressed).toBe(false);
  });

  it("keeps ids it cannot check and the wishlist page still shows the same products", async () => {
    const browser = fakeBrowser({ [WISH_KEY]: ["removed-product", "a-bag", "a-bag"] });
    const { view } = await load();
    view("w-blazer").click();
    expect(browser.saved(WISH_KEY)).toEqual(["removed-product", "a-bag", "w-blazer"]);
    expect(view().ids).toEqual(["a-bag", "w-blazer"]);

    view("a-bag").click();
    expect(browser.saved(WISH_KEY)).toEqual(["removed-product", "w-blazer"]);
    expect(view().ids).toEqual(["w-blazer"]);
    expect(view("w-blazer").pressed).toBe(true);
  });
});
