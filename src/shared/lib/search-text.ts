/**
 * Persian and English text matching for search and form input. Nothing here knows about products:
 * callers pass in the items and the texts each one can be found by.
 */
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

/**
 * The items where every word of the query starts some word of the item's text, so "men" does not
 * find "women". An empty query matches nothing.
 */
export function searchByWordPrefix<T>(items: readonly T[], query: string, textOf: (item: T) => string): T[] {
  const words = wordsOf(query.slice(0, MAX_QUERY_LENGTH));
  if (words.length === 0) return [];
  return items.filter((item) => {
    const known = indexWords(textOf(item));
    return words.every((w) => known.some((k) => k.startsWith(w)));
  });
}
