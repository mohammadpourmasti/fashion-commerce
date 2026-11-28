import { demoColors, demoProducts, demoTypes, type DemoCollection, type DemoProduct } from "./demo-catalog";

/** Words a shopper may type for a whole collection, in both languages. */
const collectionWords: Record<DemoCollection, string> = {
  women: "بانوان زنانه women",
  children: "کودکان بچگانه children kids",
  accessories: "اکسسوری accessories",
  underwear: "لباس زیر underwear lingerie",
};

export const MAX_QUERY_LENGTH = 80;

/** Persian and Arabic digits as ASCII digits. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (d) => String((d.charCodeAt(0) - (d >= "۰" ? 0x06f0 : 0x0660)) % 10));
}

/**
 * One spelling for what keyboards write in several ways: Arabic yeh and kaf, alef with madda,
 * vowel marks and the zero-width non-joiner.
 */
export function normalizeSearch(text: string): string {
  return toAsciiDigits(text.normalize("NFC"))
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/آ/g, "ا")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/‌/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Anything that is not a letter, a mark or a digit separates words. */
const WORD_BREAK = /[^\p{L}\p{M}\p{N}]+/u;
const HALF_SPACE = "‌";

/** The normalised words of a text. Apostrophes are dropped, so "girls'" and "girl's" read as "girls". */
const wordsOf = (text: string): string[] =>
  normalizeSearch(text.replace(/['’]/g, ""))
    .split(WORD_BREAK)
    .filter(Boolean);

/**
 * The words a catalogue text can be found by. A compound written with a half-space is indexed by
 * each part and by each joined tail, so "یقه‌دار" answers to "یقهدار", "یقه" and "دار".
 */
function indexWords(text: string): string[] {
  return text.split(/\s+/).flatMap((token) => {
    const parts = token.split(HALF_SPACE);
    return parts.flatMap((part, i) => [...wordsOf(part), ...wordsOf(parts.slice(i).join(""))]);
  });
}

const searchableWords = (p: DemoProduct) =>
  indexWords(
    [
      p.name.fa,
      p.name.en,
      demoTypes[p.shape].fa,
      demoTypes[p.shape].en,
      collectionWords[p.collection],
      ...p.colors.flatMap((c) => [demoColors[c].name.fa, demoColors[c].name.en]),
    ].join(" "),
  );

/**
 * Demo products where every word of the query starts some word of the product, so "men" does not
 * find "women". An empty query matches nothing.
 */
export function searchDemoProducts(query: string): DemoProduct[] {
  const words = wordsOf(query.slice(0, MAX_QUERY_LENGTH));
  if (words.length === 0) return [];
  return demoProducts.filter((p) => {
    const known = searchableWords(p);
    return words.every((w) => known.some((k) => k.startsWith(w)));
  });
}
