import { addMoney, money, type Money } from "@/shared/money/money";
import { demoColors, demoSizes, findDemoProduct, type DemoColor, type DemoProduct } from "./demo-catalog";

/**
 * Pure cart rules for the demo storefront. A line stores only the choice and the quantity; names and
 * prices are always read from the catalogue, so an edited browser store cannot change a price.
 */
export type CartLine = { productId: string; color: DemoColor; size: string; model: number; quantity: number };

export const MAX_LINE_QUANTITY = 10;

export const lineKey = (l: Omit<CartLine, "quantity">): string => `${l.productId}|${l.color}|${l.size}|${l.model}`;

const clamp = (n: number) => Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.trunc(n)));

function validLine(value: unknown): CartLine | null {
  if (typeof value !== "object" || value === null) return null;
  const { productId, color, size, model, quantity } = value as Record<string, unknown>;
  if (typeof productId !== "string") return null;
  const product = findDemoProduct(productId);
  if (!product) return null;
  if (typeof color !== "string" || !Object.hasOwn(demoColors, color) || !product.colors.includes(color as DemoColor)) return null;
  if (typeof size !== "string" || !(demoSizes[product.sizeScale] as readonly string[]).includes(size)) return null;
  if (typeof model !== "number" || !product.models[model]) return null;
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 1) return null;
  return { productId, color: color as DemoColor, size, model, quantity: clamp(quantity) };
}

/**
 * Whatever was stored, return only lines that match the catalogue. Lines with the same choice become one,
 * at the place of the first of them, under the same limit as adding to the bag.
 */
export function parseCart(value: unknown): CartLine[] {
  const lines = Array.isArray(value) ? value.flatMap((v) => validLine(v) ?? []) : [];
  return lines.reduce<CartLine[]>((cart, line) => addLine(cart, line), []);
}

/** A quantity that is not a finite number leaves the bag as it was. */
export function addLine(cart: readonly CartLine[], line: CartLine): CartLine[] {
  if (!Number.isFinite(line.quantity)) return [...cart];
  const key = lineKey(line);
  const existing = cart.find((l) => lineKey(l) === key);
  if (!existing) return [...cart, { ...line, quantity: clamp(line.quantity) }];
  return cart.map((l) => (l === existing ? { ...l, quantity: clamp(l.quantity + line.quantity) } : l));
}

export type AddOutcome = {
  readonly cart: CartLine[];
  /** How many pieces the bag really gained. */
  readonly added: number;
  readonly requested: number;
};

/** addLine() that also reports how much of the request fitted under MAX_LINE_QUANTITY. */
export function addToCart(cart: readonly CartLine[], line: CartLine): AddOutcome {
  const next = addLine(cart, line);
  return { cart: next, added: cartCount(next) - cartCount(cart), requested: line.quantity };
}

export function setLineQuantity(cart: readonly CartLine[], key: string, quantity: number): CartLine[] {
  if (!Number.isFinite(quantity)) return [...cart];
  return cart.map((l) => (lineKey(l) === key ? { ...l, quantity: clamp(quantity) } : l));
}

export function removeLine(cart: readonly CartLine[], key: string): CartLine[] {
  return cart.filter((l) => lineKey(l) !== key);
}

export const cartCount = (cart: readonly CartLine[]): number => cart.reduce((n, l) => n + l.quantity, 0);

export function lineTotal(product: DemoProduct, quantity: number): Money {
  return money(product.priceMinor * quantity, "IRR");
}

export function cartSubtotal(cart: readonly CartLine[]): Money {
  return cart.reduce((sum, l) => {
    const product = findDemoProduct(l.productId);
    return product ? addMoney(sum, lineTotal(product, l.quantity)) : sum;
  }, money(0, "IRR"));
}
