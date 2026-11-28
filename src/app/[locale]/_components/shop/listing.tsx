"use client";

import { useState } from "react";
import {
  DEMO_SORTS, demoColors, demoProducts, demoShapes, demoSizes, demoTypes, filterDemoProducts,
  type DemoCollection, type DemoColor, type DemoFilters, type DemoShape, type DemoSort,
} from "@/modules/commerce";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { CatalogTile } from "./catalog-tile";

const select = "min-h-11 max-w-44 field-sizing-content cursor-pointer bg-transparent px-1 text-sm hover:underline hover:underline-offset-4";
const density = "inline-flex size-9 items-center justify-center border";

/** A collection's products with type, colour and size filters and price sorting. */
export function Listing({ collection, locale, copy }: { collection: DemoCollection; locale: Locale; copy: Dictionary["shop"] }) {
  const [filters, setFilters] = useState<DemoFilters>({ sort: "newest" });
  const [dense, setDense] = useState(true);
  const all = demoProducts.filter((p) => p.collection === collection);
  const shown = filterDemoProducts(all, filters);
  const shapes = demoShapes.filter((s) => all.some((p) => p.shape === s));
  const colors = (Object.keys(demoColors) as DemoColor[]).filter((c) => all.some((p) => p.colors.includes(c)));
  const sizes = [...new Set(all.flatMap((p) => demoSizes[p.sizeScale] as readonly string[]))].filter((s) => s !== "one");
  const set = (patch: Partial<DemoFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const sortLabels: Record<DemoSort, string> = { newest: copy.sortNewest, "price-asc": copy.sortPriceAsc, "price-desc": copy.sortPriceDesc };
  const filtered = Boolean(filters.shape || filters.color || filters.size);

  return (
    <>
      <p className="border-b border-espresso/10 bg-sand/60 px-4 py-2 text-center text-xs text-espresso">{copy.demoNote}</p>

      {/* Stays under the header while the grid scrolls. */}
      <div role="group" aria-label={copy.filters} className="sticky top-16 z-30 border-b border-espresso/10 bg-ivory sm:top-20">
        <div className="flex flex-wrap items-center justify-between gap-x-6 px-3 py-1 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-6">
            <select aria-label={copy.type} className={select} value={filters.shape ?? ""} onChange={(e) => set({ shape: (e.target.value || undefined) as DemoShape | undefined })}>
              <option value="">{copy.type}</option>
              {shapes.map((s) => (
                <option key={s} value={s}>{demoTypes[s][locale]}</option>
              ))}
            </select>
            {sizes.length ? (
              <select aria-label={copy.size} className={select} value={filters.size ?? ""} onChange={(e) => set({ size: e.target.value || undefined })}>
                <option value="">{copy.size}</option>
                {sizes.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            ) : null}
            <select aria-label={copy.color} className={select} value={filters.color ?? ""} onChange={(e) => set({ color: (e.target.value || undefined) as DemoColor | undefined })}>
              <option value="">{copy.color}</option>
              {colors.map((c) => (
                <option key={c} value={c}>{demoColors[c].name[locale]}</option>
              ))}
            </select>
            {filtered ? (
              <button type="button" onClick={() => setFilters({ sort: filters.sort })} className="min-h-11 text-sm underline underline-offset-4">
                {copy.clear}
              </button>
            ) : null}
          </div>
          <div className="ms-auto flex items-center gap-x-4 sm:gap-x-6">
            <p className="text-sm text-stone-ink" role="status">
              {new Intl.NumberFormat(localeMeta[locale].intl).format(shown.length)} {copy.results}
            </p>
            <select aria-label={copy.sort} className={select} value={filters.sort} onChange={(e) => set({ sort: e.target.value as DemoSort })}>
              {DEMO_SORTS.map((s) => (
                <option key={s} value={s}>{sortLabels[s]}</option>
              ))}
            </select>
            {/* Grid density only matters where more than three columns fit. */}
            <div className="hidden gap-1 lg:flex">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={dense === value}
                  aria-label={value ? copy.gridSmall : copy.gridLarge}
                  onClick={() => setDense(value)}
                  className={cn(density, dense === value ? "border-espresso" : "border-transparent text-stone")}
                >
                  <GridIcon columns={value ? 3 : 2} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {shown.length ? (
        <ul className={cn("grid grid-cols-2 gap-x-px gap-y-8 pb-12 md:grid-cols-3", dense && "lg:grid-cols-4 xl:grid-cols-5")}>
          {shown.map((p) => (
            <li key={p.id} className="min-w-0">
              <CatalogTile product={p} locale={locale} copy={copy} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-16 text-center text-muted">{copy.noResults}</p>
      )}
    </>
  );
}

function GridIcon({ columns }: { columns: 2 | 3 }) {
  const step = 18 / columns;
  const cells = Array.from({ length: columns * columns }, (_, i) => ({ x: 3 + (i % columns) * step, y: 3 + Math.floor(i / columns) * step }));
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x + 0.5} y={c.y + 0.5} width={step - 1.5} height={step - 1.5} />
      ))}
    </svg>
  );
}
