import { demoColors, type DemoColor, type DemoShape } from "@/modules/commerce";
import { cn } from "@/shared/lib/cn";

/** Generic outlines, so a product without photography never looks like a real photograph. */
const outlines: Record<DemoShape, string> = {
  blazer: "M38 18 24 26 16 70l9 2 5-30v50h40V42l5 30 9-2-8-44-14-8-12 28ZM38 18l12 6 12-6M50 46v46",
  coat: "M38 14 24 22 16 72l9 2 5-32-3 60h46l-3-60 5 32 9-2-8-50-14-8-12 24ZM30 58h40",
  dress: "M38 16c0 8 24 8 24 0l12 8-4 16-8-3-2 13 16 42H24l16-42-2-13-8 3-4-16ZM40 50h20",
  knit: "M39 22c2 9 20 9 22 0l16 8 8 24-12 4-4-10v40H31V48l-4 10-12-4 8-24Z",
  shirt: "M40 18 24 26l-8 28 12 4 4-12v46h36V46l4 12 12-4-8-28-16-8-10 12ZM50 30v62",
  skirt: "M36 24h28l16 68H20ZM36 32h28M42 32l-8 60M50 32v60M58 32l8 60",
  trousers: "M34 14h32l8 80H56l-6-54-6 54H26ZM34 22h32",
  bag: "M26 46h48l6 40H20ZM36 46V36a14 14 0 0 1 28 0v10M24 58h52M46 58v8h8v-8",
  shoe: "M16 54c14 2 22 18 40 18 14 0 28 2 28 10H54L38 72l-4 14h-6l-2-22c-6-2-10-5-10-10Z",
  belt: "M12 46h76v14H12ZM24 40h20v26H24ZM34 53h14M62 53h1M72 53h1",
  scarf: "M20 24h60L50 82ZM30 32h40L50 70Z",
  glasses: "M16 46h28v10c0 14-28 14-28 0ZM56 46h28v10c0 14-28 14-28 0ZM44 50c3-4 9-4 12 0M16 48l-8-4M84 48l8-4",
  bra: "M18 34v22c4 18 28 18 32 0 4 18 28 18 32 0V34L58 54H42ZM26 40l6-22M74 40l-6-22",
  brief: "M20 34h60l-4 18c-14 2-20 14-22 30h-8c-2-16-8-28-22-30ZM21 40h58",
  slip: "M30 38l20 14 20-14-2 52H32ZM34 40V16M66 40V16",
  robe: "M36 16 22 24l-8 46 12 2 4-26-3 52h46l-3-52 4 26 12-2-8-46-14-8-14 40ZM28 58h44M48 58l-4 24M52 58l6 22",
};

/** The picture area of a product that has no photograph yet; the outline takes the chosen colour. */
export function ProductArt({ shape, color, className }: { shape: DemoShape; color?: DemoColor; className?: string }) {
  return (
    <span className={cn("flex items-center justify-center bg-sand", className)} aria-hidden="true">
      <svg viewBox="0 0 100 108" className="w-3/5 max-w-72 text-stone" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinejoin="round" strokeLinecap="round">
        <path d={outlines[shape]} style={color ? { fill: demoColors[color].hex, fillOpacity: 0.8 } : undefined} />
      </svg>
    </span>
  );
}
