import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as BrowserStore from "./browser-store";

const src = resolve(process.cwd(), "src");

/** The project files a source file loads at run time; type-only imports are erased by the compiler. */
function runtimeImports(file: string): string[] {
  const code = readFileSync(file, "utf8");
  // A "use server" module stays on the server: the browser only gets a reference to each action.
  if (/^\s*["']use server["']/.test(code)) return [];
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const named = node.importClause?.namedBindings;
      const onlyTypes = !node.importClause?.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly);
      if (!onlyTypes) found.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) {
      found.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText() === "require")) {
      const [target] = node.arguments;
      if (!target || !ts.isStringLiteral(target)) throw new Error(`${file}: an import target that cannot be followed`);
      found.push(target.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.flatMap((specifier) => {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return [];
    // Stylesheets and images hold no code that could import a catalogue. JSON is not skipped: a
    // client file importing data must be looked at, so it fails the walk as unresolved.
    if (/\.(css|svg|png|webp|jpe?g)$/.test(specifier)) return [];
    const base = specifier.startsWith("@/") ? join(src, specifier.slice(2)) : resolve(dirname(file), specifier);
    const target = [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find(existsSync);
    if (!target) throw new Error(`${file}: cannot resolve ${specifier}`);
    return [target];
  });
}

function loadedBy(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [join(src, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...runtimeImports(file));
  }
  return [...seen].map((f) => relative(src, f).replaceAll("\\", "/")).sort();
}

const shop = "app/[locale]/_components/shop";
const isCatalogue = (file: string) => file === "modules/commerce/index.ts" || file.endsWith("/demo-catalog.ts");

describe("code that must run without the demo catalogue", () => {
  it.each([
    `${shop}/bag-count.tsx`,
    `${shop}/browser-store.ts`,
    `${shop}/stored-bag.ts`,
    `${shop}/wish-button.tsx`,
    `${shop}/shop-view.ts`,
    `${shop}/product-art.tsx`,
    "shared/cart/cart-lines.ts",
    "shared/checkout/checkout-form.ts",
    "shared/lib/search-text.ts",
    "modules/commerce/domain/demo-checkout.ts",
  ])("%s does not load it, directly or indirectly", (entry) => {
    expect(loadedBy(entry).filter(isCatalogue)).toEqual([]);
  });

  it("keeps the header count down to the shared rules and the browser store", () => {
    expect(loadedBy(`${shop}/bag-count.tsx`)).toEqual(["app/[locale]/_components/orders/bag.ts", `${shop}/bag-count.tsx`, `${shop}/browser-store.ts`, "shared/cart/cart-lines.ts", "shared/money/money.ts"]);
  });

  it("is checked by a walk that does find the catalogue where it is used", () => {
    expect(loadedBy(`${shop}/demo-views.ts`).filter(isCatalogue)).toEqual(["modules/commerce/domain/demo-catalog.ts", "modules/commerce/index.ts"]);
  });
});

/** Every source file that starts with the "use client" directive: the roots of the browser bundle. */
const clientFiles = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .filter((f) => /^\s*["']use client["']/.test(readFileSync(join(src, f), "utf8")))
  .sort();

describe("the browser bundle never contains the demo catalogue", () => {
  it("finds the client components", () => {
    expect(clientFiles).toEqual(expect.arrayContaining([`${shop}/listing.tsx`, `${shop}/cart-view.tsx`, `${shop}/product-detail.tsx`]));
  });

  // Client components get product data as props from server components (`demo-views.ts`), so no file
  // they load may import the catalogue at run time. Type-only imports are erased and allowed.
  it.each(clientFiles)("%s does not load it, directly or indirectly", (entry) => {
    expect(loadedBy(entry).filter(isCatalogue)).toEqual([]);
  });
});

describe("header count with products no catalogue knows", () => {
  afterEach(() => {
    vi.doUnmock("./browser-store");
    vi.resetModules();
  });

  const cartText = JSON.stringify([
    { productId: "unknown-1", color: "teal", size: "Q", model: 0, quantity: 2 },
    { productId: "unknown-2", color: "teal", size: "Q", model: 3, quantity: 5 },
  ]);

  async function render(stored: string | null) {
    vi.resetModules();
    // Only the React subscription is replaced (a server render never reads the browser snapshot).
    vi.doMock("./browser-store", async (original) => ({ ...(await original<typeof BrowserStore>()), useStored: () => stored }));
    const { BagCount } = await import("./bag-count");
    return renderToString(createElement(BagCount, { intl: "en-US" }));
  }

  it("counts the stored lines", async () => {
    expect(await render(cartText)).toContain(">7</span>");
  });

  it("shows zero before the browser is read and for unreadable storage", async () => {
    expect(await render(null)).toContain(">0</span>");
    expect(await render("not json")).toContain(">0</span>");
  });

  it("never writes to storage while reading", async () => {
    const data = new Map([["avenor.demo.cart", cartText], ["avenor.demo.wishlist", '["unknown-1"]']]);
    const setItem = vi.fn();
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem, removeItem }, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.resetModules();
    const { CART_KEY, json, read, subscribe } = await import("./browser-store");
    const { parseStoredLines } = await import("@/shared/cart/cart-lines");
    const unsubscribe = subscribe(() => {});
    expect(parseStoredLines(json(read(CART_KEY)))).toHaveLength(2);
    unsubscribe();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });
});
