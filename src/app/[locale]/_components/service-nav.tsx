import Link from "next/link";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { INFO_PAGES, type InfoPage } from "./info-pages";

export function ServiceNav({
  locale,
  dict,
  current,
  className,
  linkClassName,
}: {
  locale: Locale;
  dict: Dictionary;
  current?: InfoPage;
  className?: string;
  linkClassName?: string;
}) {
  return (
    <nav aria-label={dict.info.navLabel}>
      <ul className={className}>
        {INFO_PAGES.map((page) => (
          <li key={page}>
            <Link
              href={`/${locale}/info/${page}`}
              aria-current={page === current ? "page" : undefined}
              className={cn("block text-sm text-espresso hover:underline hover:underline-offset-4", page === current && "font-semibold", linkClassName)}
            >
              {dict.info.pages[page].title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
