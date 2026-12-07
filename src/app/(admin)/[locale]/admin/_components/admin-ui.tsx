import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Eyebrow, Heading } from "@/shared/ui";

/*
 * The admin's own building blocks. Tables, forms and dialogs are added with the first screen that
 * needs them.
 */

/** The surface every panel of the admin sits on. */
export const adminCard = "rounded-card border border-champagne-soft bg-white";

/** The top of a page: where it belongs, its title and one line about it. */
export function PageHeader({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div>
      <Eyebrow className="text-plum!">{eyebrow}</Eyebrow>
      <Heading as="h1" className="mt-3">{title}</Heading>
      <span aria-hidden="true" className="mt-5 block h-px w-12 bg-champagne" />
      {intro ? <p className="mt-5 max-w-prose text-muted">{intro}</p> : null}
    </div>
  );
}

/** A short state in words, never in colour alone. */
export function StatusBadge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border border-champagne bg-white px-3 py-1 text-xs font-medium text-espresso", className)}>{children}</span>;
}
