"use client";

import { cn } from "@/shared/lib/cn";
import { HeartIcon } from "../icons";
import { useStoredWishlist } from "./stored-bag";

/**
 * Saves or unsaves one product. It only asks whether this id is saved, so it needs no catalogue and
 * keeps every other saved id as it is, including ids no catalogue at hand knows.
 */
export function WishButton({ id, name, save, unsave, className }: { id: string; name: string; save: string; unsave: string; className?: string }) {
  const { ids, toggle } = useStoredWishlist();
  const saved = ids?.includes(id) ?? false;
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`${saved ? unsave : save}: ${name}`}
      onClick={() => toggle(id)}
      className={cn("inline-flex size-11 items-center justify-center text-espresso hover:text-stone-ink", className)}
    >
      <HeartIcon fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
