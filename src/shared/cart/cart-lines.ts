/**
 * Bag and wishlist rules that need no product data. Nothing here may import a catalogue: code that
 * only reads or counts what the browser stored must work without one. Rules that do depend on
 * products receive the catalogue as an argument.
 */
import { addMoney, money, type Money } from "@/shared/money/money";

export type StoredCartLine = { productId: string; color: string; size: string; model: number; quantity: number };

export const MAX_LINE_QUANTITY = 10;

export const lineKey = (l: Omit<StoredCartLine, "quantity">): string => `${l.productId}|${l.color}|${l.size}|${l.model}`;

const clamp = (n: number) => Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.trunc(n)));

/** A stored value that has the shape of a line. Whether such a product exists is not checked here. */
function readLine(value: unknown): StoredCartLine | null {
  if (typeof value !== "object" || value === null) return null;
  const { productId, color, size, model, quantity } = value as Record<string, unknown>;
  if (typeof productId !== "string" || typeof color !== "string" || typeof size !== "string") return null;
  if (typeof model !== "number" || !Number.isInteger(model) || model < 0) return null;
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 1) return null;
  return { productId, color, size, model, quantity: clamp(quantity) };
}

/** Lines with the same choice become one, at the place of the first of them, under the same limit as adding to the bag. */
const mergeLines = <L extends StoredCartLine>(lines: readonly L[]): L[] => lines.reduce<L[]>((cart, line) => addLine(cart, line), []);

const readLines = (value: unknown): StoredCartLine[] => (Array.isArray(value) ? value.flatMap((v) => readLine(v) ?? []) : []);

/**
 * Every well-formed stored line, merged, including lines no catalogue is at hand to confirm.
 * For reading and counting only.
 */
export function parseStoredLines(value: unknown): StoredCartLine[] {
  return mergeLines(readLines(value));
}

/** What the cart rules need to know about one product. */
export type CartProductRules = {
  readonly colors: readonly string[];
  readonly sizes: readonly string[];
  readonly modelCount: number;
  /** Integer rials (IRR). */
  readonly unitPriceMinor: number;
};

/** Looks a product up; `undefined` when the catalogue does not have it. */
export type CartCatalog = (productId: string) => CartProductRules | undefined;

/**
 * Only the lines the given catalogue confirms, merged. A catalogue that lacks a product drops its
 * lines, so never write this result back unless the catalogue is complete.
 */
export function parseCartAgainst(value: unknown, catalog: CartCatalog): StoredCartLine[] {
  return mergeLines(
    readLines(value).filter((line) => {
      const product = catalog(line.productId);
      return (
        product !== undefined &&
        product.colors.includes(line.color) &&
        product.sizes.includes(line.size) &&
        line.model < product.modelCount
      );
    }),
  );
}

/** A quantity that is not a finite number leaves the bag as it was. */
export function addLine<L extends StoredCartLine>(cart: readonly L[], line: L): L[] {
  if (!Number.isFinite(line.quantity)) return [...cart];
  const key = lineKey(line);
  const existing = cart.find((l) => lineKey(l) === key);
  if (!existing) return [...cart, { ...line, quantity: clamp(line.quantity) }];
  return cart.map((l) => (l === existing ? { ...l, quantity: clamp(l.quantity + line.quantity) } : l));
}

export type StoredAddOutcome<L extends StoredCartLine> = {
  readonly cart: L[];
  /** How many pieces the bag really gained. */
  readonly added: number;
  readonly requested: number;
};

/** addLine() that also reports how much of the request fitted under MAX_LINE_QUANTITY. */
export function addToCart<L extends StoredCartLine>(cart: readonly L[], line: L): StoredAddOutcome<L> {
  const next = addLine(cart, line);
  return { cart: next, added: cartCount(next) - cartCount(cart), requested: line.quantity };
}

export function setLineQuantity<L extends StoredCartLine>(cart: readonly L[], key: string, quantity: number): L[] {
  if (!Number.isFinite(quantity)) return [...cart];
  return cart.map((l) => (lineKey(l) === key ? { ...l, quantity: clamp(quantity) } : l));
}

export function removeLine<L extends StoredCartLine>(cart: readonly L[], key: string): L[] {
  return cart.filter((l) => lineKey(l) !== key);
}

/** Pieces in the bag: the quantities of all lines added up. */
export const cartCount = (cart: readonly StoredCartLine[]): number => cart.reduce((n, l) => n + l.quantity, 0);

/** Priced by the given catalogue; a line it does not know adds nothing. */
export function cartSubtotalAgainst(cart: readonly StoredCartLine[], catalog: CartCatalog): Money {
  return cart.reduce((sum, l) => {
    const product = catalog(l.productId);
    return product ? addMoney(sum, money(product.unitPriceMinor * l.quantity, "IRR")) : sum;
  }, money(0, "IRR"));
}

/** Stored product ids, each once, in the order of first appearance. Existence is not checked here. */
export function parseStoredIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string"))] : [];
}
