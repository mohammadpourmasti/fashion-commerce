"use client";

import { useState } from "react";
import type { DemoColor, DemoShape } from "@/modules/commerce";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { ArrowIcon } from "../icons";
import { ProductArt } from "./product-art";

/** Room for this many photographs per product; until they exist every view shows the outline. */
const VIEWS = [0, 1, 2, 3] as const;

const arrow = "absolute top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center bg-ivory/80 hover:bg-ivory";

/** A thumbnail rail beside one large view, with previous and next arrows. */
export function ProductGallery({ shape, color, copy, number }: { shape: DemoShape; color: DemoColor; copy: Dictionary["shop"]; number: Intl.NumberFormat }) {
  const [view, setView] = useState(0);
  const step = (by: number) => setView((v) => (v + by + VIEWS.length) % VIEWS.length);
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <ul className="order-2 grid grid-cols-4 gap-2 sm:order-1 sm:flex sm:w-16 sm:shrink-0 sm:flex-col lg:w-20">
        {VIEWS.map((i) => (
          <li key={i}>
            <button type="button" aria-pressed={view === i} aria-label={`${copy.view} ${number.format(i + 1)}`} onClick={() => setView(i)} className={cn("block w-full border", view === i ? "border-espresso" : "border-transparent")}>
              <ProductArt shape={shape} color={color} className="aspect-[3/4] w-full" />
            </button>
          </li>
        ))}
      </ul>
      <div className="relative order-1 min-w-0 flex-1 sm:order-2">
        <ProductArt shape={shape} color={color} className="aspect-[3/4] w-full" />
        {/* The arrows point along the reading direction (the icon flips itself in RTL). */}
        <button type="button" aria-label={copy.previousView} onClick={() => step(-1)} className={cn(arrow, "start-2")}>
          <ArrowIcon className="rotate-180" />
        </button>
        <button type="button" aria-label={copy.nextView} onClick={() => step(1)} className={cn(arrow, "end-2")}>
          <ArrowIcon />
        </button>
        <p className="absolute inset-x-0 bottom-4 text-center text-sm text-stone-ink" aria-live="polite">
          {copy.imageSoon} · {number.format(view + 1)}/{number.format(VIEWS.length)}
        </p>
      </div>
    </div>
  );
}
