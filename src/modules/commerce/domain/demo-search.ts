import { searchByWordPrefix } from "@/shared/lib/search-text";
import { demoColors, demoProducts, demoTypes, type DemoCollection, type DemoProduct } from "./demo-catalog";

/** Words a shopper may type for a whole collection, in both languages. */
const collectionWords: Record<DemoCollection, string> = {
  women: "بانوان زنانه women",
  children: "کودکان بچگانه children kids",
  accessories: "اکسسوری accessories",
  underwear: "لباس زیر underwear lingerie",
};

export { MAX_QUERY_LENGTH, normalizeSearch, toAsciiDigits } from "@/shared/lib/search-text";

const searchableText = (p: DemoProduct) =>
  [
    p.name.fa,
    p.name.en,
    demoTypes[p.shape].fa,
    demoTypes[p.shape].en,
    collectionWords[p.collection],
    ...p.colors.flatMap((c) => [demoColors[c].name.fa, demoColors[c].name.en]),
  ].join(" ");

/** Demo products matching the query by the shared word-prefix rule (`@/shared/lib/search-text`). */
export function searchDemoProducts(query: string): DemoProduct[] {
  return searchByWordPrefix(demoProducts, query, searchableText);
}
