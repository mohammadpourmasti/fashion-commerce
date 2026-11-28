/**
 * Sample catalogue for the demo storefront (ADR-036). Every name, price and option here is made up so
 * the shop can be designed and clicked through before the real catalogue exists. It is shown only in
 * development and the private preview, never in production, and never written to the database.
 * There is no product photography yet: `shape` picks a neutral outline drawing.
 */

type Text = { readonly fa: string; readonly en: string };

export const demoColors = {
  cream: { hex: "#e9dcc3", name: { fa: "کرم", en: "Cream" } },
  white: { hex: "#f7f4ee", name: { fa: "سفید", en: "White" } },
  black: { hex: "#1f1b1a", name: { fa: "مشکی", en: "Black" } },
  camel: { hex: "#b58a5c", name: { fa: "شتری", en: "Camel" } },
  brown: { hex: "#5a3d2e", name: { fa: "قهوه‌ای", en: "Brown" } },
  wine: { hex: "#6b252d", name: { fa: "زرشکی", en: "Wine" } },
  navy: { hex: "#27324a", name: { fa: "سرمه‌ای", en: "Navy" } },
  blush: { hex: "#d9aca4", name: { fa: "گلبهی", en: "Blush" } },
} as const;
export type DemoColor = keyof typeof demoColors;

export const demoShapes = ["blazer", "coat", "dress", "knit", "shirt", "skirt", "trousers", "bag", "shoe", "belt", "scarf", "glasses", "bra", "brief", "slip", "robe"] as const;
export type DemoShape = (typeof demoShapes)[number];

export const demoTypes: Record<DemoShape, Text> = {
  blazer: { fa: "کت", en: "Blazers" },
  coat: { fa: "پالتو", en: "Coats" },
  dress: { fa: "پیراهن", en: "Dresses" },
  knit: { fa: "بافت", en: "Knitwear" },
  shirt: { fa: "پیراهن یقه‌دار", en: "Shirts" },
  skirt: { fa: "دامن", en: "Skirts" },
  trousers: { fa: "شلوار", en: "Trousers" },
  bag: { fa: "کیف", en: "Bags" },
  shoe: { fa: "کفش", en: "Shoes" },
  belt: { fa: "کمربند", en: "Belts" },
  scarf: { fa: "شال و روسری", en: "Scarves" },
  glasses: { fa: "عینک", en: "Sunglasses" },
  bra: { fa: "سوتین", en: "Bras" },
  brief: { fa: "شورت", en: "Briefs" },
  slip: { fa: "تاپ و زیرپوش", en: "Camisoles" },
  robe: { fa: "ربدوشامبر", en: "Robes" },
};

export const demoSizes = {
  women: ["XS", "S", "M", "L", "XL"],
  children: ["2-3", "4-5", "6-7", "8-9", "10-11"],
  shoes: ["36", "37", "38", "39", "40"],
  bras: ["70B", "75B", "75C", "80B", "80C", "85C"],
  intimates: ["S", "M", "L", "XL"],
  belts: ["75", "85", "95"],
  one: ["one"],
} as const;
export type DemoSizeScale = keyof typeof demoSizes;

export type DemoCollection = "women" | "children" | "accessories" | "underwear";

export type DemoProduct = {
  readonly id: string;
  readonly collection: DemoCollection;
  readonly shape: DemoShape;
  readonly name: Text;
  readonly description: Text;
  readonly material: Text;
  /** Integer rials (IRR); shown in toman. */
  readonly priceMinor: number;
  readonly colors: readonly DemoColor[];
  readonly sizeScale: DemoSizeScale;
  /** Cuts or styles of the same piece; the first is the default. */
  readonly models: readonly Text[];
};

const models = {
  jacket: [{ fa: "تک‌دکمه", en: "Single button" }, { fa: "دو ردیف دکمه", en: "Double-breasted" }],
  length: [{ fa: "میدی", en: "Midi" }, { fa: "بلند", en: "Maxi" }],
  fit: [{ fa: "راسته", en: "Straight" }, { fa: "گشاد", en: "Wide" }],
  neck: [{ fa: "یقه‌گرد", en: "Crew neck" }, { fa: "یقه‌اسکی", en: "Roll neck" }],
  classic: [{ fa: "کلاسیک", en: "Classic" }],
  bag: [{ fa: "متوسط", en: "Medium" }, { fa: "کوچک", en: "Small" }],
  bra: [{ fa: "فنردار", en: "Underwired" }, { fa: "بدون فنر", en: "Wire-free" }],
  brief: [{ fa: "فاق‌بلند", en: "High waist" }, { fa: "فاق‌متوسط", en: "Mid waist" }],
} as const;

const materials = {
  wool: { fa: "۷۰٪ پشم، ۳۰٪ ویسکوز", en: "70% wool, 30% viscose" },
  cotton: { fa: "۱۰۰٪ نخ پنبه", en: "100% cotton" },
  knit: { fa: "۸۰٪ نخ پنبه، ۲۰٪ کشمیر", en: "80% cotton, 20% cashmere" },
  silk: { fa: "ساتن ابریشمی", en: "Silk satin" },
  leather: { fa: "چرم طبیعی", en: "Genuine leather" },
  acetate: { fa: "استات", en: "Acetate" },
  lace: { fa: "گیپور و میکروفایبر", en: "Lace and microfibre" },
} as const;

type Row = [
  id: string, collection: DemoCollection, shape: DemoShape, fa: string, en: string, toman: number,
  colors: DemoColor[], sizeScale: DemoSizeScale, model: keyof typeof models, material: keyof typeof materials,
];

const rows: Row[] = [
  ["w-blazer", "women", "blazer", "کت کلاسیک آوا", "Ava tailored blazer", 4_850_000, ["cream", "black", "camel"], "women", "jacket", "wool"],
  ["w-dress", "women", "dress", "پیراهن مشکی نیلا", "Nila dress", 3_900_000, ["black", "wine", "navy"], "women", "length", "silk"],
  ["w-coat", "women", "coat", "پالتو کمربنددار رها", "Raha belted coat", 7_600_000, ["camel", "cream"], "women", "classic", "wool"],
  ["w-knit", "women", "knit", "بافت آستین‌کوتاه ترمه", "Termeh knit top", 1_950_000, ["cream", "white", "blush"], "women", "neck", "knit"],
  ["w-trousers", "women", "trousers", "شلوار پارچه‌ای سارا", "Sara tailored trousers", 2_700_000, ["black", "cream", "brown"], "women", "fit", "wool"],
  ["w-skirt", "women", "skirt", "دامن پلیسه مهسا", "Mahsa pleated skirt", 2_350_000, ["camel", "black"], "women", "length", "silk"],
  ["c-dress", "children", "dress", "پیراهن دخترانه نازنین", "Nazanin girls' dress", 1_680_000, ["blush", "cream", "wine"], "children", "classic", "cotton"],
  ["c-blazer", "children", "blazer", "کت پسرانه آرین", "Arian boys' blazer", 2_150_000, ["brown", "navy"], "children", "classic", "wool"],
  ["c-knit", "children", "knit", "بافت بچگانه پرنیا", "Parnia kids' knit", 1_120_000, ["cream", "camel", "blush"], "children", "neck", "knit"],
  ["c-trousers", "children", "trousers", "شلوار بچگانه کیان", "Kian kids' trousers", 980_000, ["cream", "navy", "brown"], "children", "fit", "cotton"],
  ["c-shirt", "children", "shirt", "پیراهن یقه‌دار سام", "Sam collared shirt", 860_000, ["white", "cream"], "children", "classic", "cotton"],
  ["c-coat", "children", "coat", "پالتو بچگانه هلیا", "Helia kids' coat", 2_900_000, ["camel", "wine"], "children", "classic", "wool"],
  ["a-bag", "accessories", "bag", "کیف دستی لیا", "Lia handbag", 3_450_000, ["cream", "wine", "brown"], "one", "bag", "leather"],
  ["a-shoe", "accessories", "shoe", "کفش پاشنه‌دار رُز", "Rose pumps", 2_980_000, ["wine", "black", "camel"], "shoes", "classic", "leather"],
  ["a-belt", "accessories", "belt", "کمربند چرم دنا", "Dena leather belt", 890_000, ["brown", "black", "wine"], "belts", "classic", "leather"],
  ["a-scarf", "accessories", "scarf", "روسری ابریشمی گلسا", "Golsa silk scarf", 1_240_000, ["cream", "wine", "blush"], "one", "classic", "silk"],
  ["a-glasses", "accessories", "glasses", "عینک آفتابی تارا", "Tara sunglasses", 1_560_000, ["black", "brown"], "one", "classic", "acetate"],
  ["u-bra", "underwear", "bra", "سوتین گیپور یاس", "Yas lace bra", 780_000, ["wine", "cream", "black"], "bras", "bra", "lace"],
  ["u-brief", "underwear", "brief", "شورت گیپور یاس", "Yas lace brief", 420_000, ["wine", "cream", "black"], "intimates", "brief", "lace"],
  ["u-slip", "underwear", "slip", "تاپ ساتن شبنم", "Shabnam satin camisole", 960_000, ["wine", "black", "blush"], "intimates", "classic", "silk"],
  ["u-robe", "underwear", "robe", "ربدوشامبر ساتن ماهک", "Mahak satin robe", 2_200_000, ["cream", "blush"], "intimates", "length", "silk"],
];

export const demoProducts: readonly DemoProduct[] = rows.map(([id, collection, shape, fa, en, toman, colors, sizeScale, model, material]) => ({
  id,
  collection,
  shape,
  name: { fa, en },
  description: {
    fa: `${fa} با دوختی ساده و ظریف، برای استفادهٔ روزمره و مهمانی. این توضیح نمونه است و با اطلاعات واقعی محصول جایگزین می‌شود.`,
    en: `${en}: a simple, refined cut for every day and for occasions. This is sample text until real product details are added.`,
  },
  material: materials[material],
  priceMinor: toman * 10,
  colors,
  sizeScale,
  models: models[model],
}));

export function findDemoProduct(id: string): DemoProduct | undefined {
  return demoProducts.find((p) => p.id === id);
}

export const DEMO_SORTS = ["newest", "price-asc", "price-desc"] as const;
export type DemoSort = (typeof DEMO_SORTS)[number];

export type DemoFilters = { shape?: DemoShape; color?: DemoColor; size?: string; sort: DemoSort };

/** Filtering and sorting for a listing. "newest" keeps the catalogue's own order. */
export function filterDemoProducts(products: readonly DemoProduct[], { shape, color, size, sort }: DemoFilters): DemoProduct[] {
  const result = products.filter(
    (p) =>
      (!shape || p.shape === shape) &&
      (!color || p.colors.includes(color)) &&
      (!size || (demoSizes[p.sizeScale] as readonly string[]).includes(size)),
  );
  if (sort !== "newest") result.sort((a, b) => (sort === "price-asc" ? a.priceMinor - b.priceMinor : b.priceMinor - a.priceMinor));
  return result;
}

/** Same collection first, with pieces of the same type ahead of the rest; never the product itself. */
export function relatedDemoProducts(product: DemoProduct, limit = 4): DemoProduct[] {
  const score = (p: DemoProduct) => (p.collection === product.collection ? 2 : 0) + (p.shape === product.shape ? 1 : 0);
  return demoProducts
    .filter((p) => p.id !== product.id)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}
