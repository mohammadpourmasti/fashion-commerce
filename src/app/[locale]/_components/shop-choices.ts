/**
 * The choices on a real product page (ADR-045): which combination a shopper's picks add up to, what
 * it costs, and whether it is in stock. Plain values and pure functions, so they run in the browser
 * and are tested without one. A "selection" holds at most one value per choice (colour, size, ...).
 */

export interface ChoiceAxis {
  readonly id: string;
  readonly kind: "color" | "size" | "other";
  readonly name: string;
  readonly values: readonly { readonly id: string; readonly label: string; readonly swatchHex: string | null }[];
}

export interface ChoiceVariant {
  readonly id: string;
  /** One value per choice the product has. */
  readonly valueIds: readonly string[];
}

export interface ChoicePrice {
  readonly amountMinor: number;
  readonly wasMinor: number | null;
  readonly discountName: string | null;
}

export type ChoiceStock = { readonly state: "in_stock" } | { readonly state: "low"; readonly left: number } | { readonly state: "out" };

export type Selection = Readonly<Record<string, string | undefined>>;

const picked = (selection: Selection): string[] => Object.values(selection).filter((v): v is string => v !== undefined);

/** The combinations that fit what is picked so far. */
export function fitting(variants: readonly ChoiceVariant[], selection: Selection): ChoiceVariant[] {
  const wanted = picked(selection);
  return variants.filter((v) => wanted.every((id) => v.valueIds.includes(id)));
}

/**
 * Where the shopper starts: the first colour is picked (so its pictures show), and a choice with one
 * value only is picked for them. Sizes and other choices with several values stay open.
 */
export function startingSelection(axes: readonly ChoiceAxis[]): Selection {
  return Object.fromEntries(axes.flatMap((a) => (a.values.length === 1 || a.kind === "color" ? [[a.id, a.values[0]!.id]] : [])));
}

/** The one combination the picks name, or null while a choice is open or when no such combination is sold. */
export function chosenVariant(axes: readonly ChoiceAxis[], variants: readonly ChoiceVariant[], selection: Selection): ChoiceVariant | null {
  if (axes.some((a) => selection[a.id] === undefined)) return null;
  return fitting(variants, selection)[0] ?? null;
}

/**
 * Whether picking `valueId` leaves anything to buy: some combination with it, fitting the other
 * picks, that has a price and is not out of stock. Used to mark an option "sold out" before it is picked.
 */
export function optionAvailable(axisId: string, valueId: string, variants: readonly ChoiceVariant[], selection: Selection, prices: Readonly<Record<string, ChoicePrice | undefined>>, stock: Readonly<Record<string, ChoiceStock | undefined>>): boolean {
  const fits = fitting(variants, { ...selection, [axisId]: valueId });
  return fits.some((v) => prices[v.id] !== undefined && (stock[v.id]?.state ?? "out") !== "out");
}

/** The cheapest priced combination among `variants`, and whether others cost more. */
export function priceOf(variants: readonly ChoiceVariant[], prices: Readonly<Record<string, ChoicePrice | undefined>>): { price: ChoicePrice; isRange: boolean } | null {
  const priced = variants.flatMap((v) => (prices[v.id] ? [prices[v.id]!] : []));
  if (priced.length === 0) return null;
  const cheapest = priced.reduce((best, p) => (p.amountMinor < best.amountMinor ? p : best));
  return { price: cheapest, isRange: priced.some((p) => p.amountMinor !== cheapest.amountMinor) };
}

/** The pictures to show: those of the picked colour and the ones that belong to every colour; all of them when none fit. */
export function picturesFor<T extends { readonly colorValueId: string | null }>(images: readonly T[], colorValueId: string | undefined): T[] {
  const mine = images.filter((i) => i.colorValueId === null || i.colorValueId === colorValueId);
  return mine.length > 0 ? mine : [...images];
}
