import {
  addLine as addStoredLine, addToCart as addStoredToCart, cartSubtotalAgainst, parseCartAgainst,
  removeLine as removeStoredLine, setLineQuantity as setStoredLineQuantity,
  type CartCatalog, type StoredAddOutcome,
} from "@/shared/cart/cart-lines";
import { money, type Money } from "@/shared/money/money";
import { demoSizes, findDemoProduct, type DemoColor, type DemoProduct } from "./demo-catalog";

export { cartCount, lineKey, MAX_LINE_QUANTITY } from "@/shared/cart/cart-lines";

/**
 * The demo storefront's cart: the shared rules (`@/shared/cart/cart-lines`) joined to the sample
 * catalogue. A line stores only the choice and the quantity; names and prices are always read from
 * the catalogue, so an edited browser store cannot change a price.
 */
export type CartLine = { productId: string; color: DemoColor; size: string; model: number; quantity: number };

export type AddOutcome = StoredAddOutcome<CartLine>;

const demoCartCatalog: CartCatalog = (productId) => {
  const product = findDemoProduct(productId);
  return product && {
    colors: product.colors,
    sizes: demoSizes[product.sizeScale],
    modelCount: product.models.length,
    unitPriceMinor: product.priceMinor,
  };
};

/** Whatever was stored, return only lines that match the catalogue, with equal choices merged. */
export function parseCart(value: unknown): CartLine[] {
  // The catalogue check accepts only a product's own colours, so every remaining colour is a DemoColor.
  return parseCartAgainst(value, demoCartCatalog) as CartLine[];
}

export const addLine: (cart: readonly CartLine[], line: CartLine) => CartLine[] = addStoredLine;
export const addToCart: (cart: readonly CartLine[], line: CartLine) => AddOutcome = addStoredToCart;
export const setLineQuantity: (cart: readonly CartLine[], key: string, quantity: number) => CartLine[] = setStoredLineQuantity;
export const removeLine: (cart: readonly CartLine[], key: string) => CartLine[] = removeStoredLine;

export function lineTotal(product: DemoProduct, quantity: number): Money {
  return money(product.priceMinor * quantity, "IRR");
}

export function cartSubtotal(cart: readonly CartLine[]): Money {
  return cartSubtotalAgainst(cart, demoCartCatalog);
}
