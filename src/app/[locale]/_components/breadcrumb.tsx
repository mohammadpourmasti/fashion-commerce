import Link from "next/link";
import { cn } from "@/shared/lib/cn";

export type BreadcrumbItem = { label: string; href?: string };

/** The last item is the current page (no link). Separators are decorative. */
export function Breadcrumb({ items, label, className }: { items: readonly BreadcrumbItem[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={className}>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-stone-ink">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`} className="flex items-center gap-2">
              {item.href && !last ? (
                <Link href={item.href} className="link-underline inline-flex min-h-8 items-center hover:text-stone-ink">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={cn(last && "font-medium text-espresso")}>
                  {item.label}
                </span>
              )}
              {last ? null : (
                <span aria-hidden="true" className="text-champagne">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
