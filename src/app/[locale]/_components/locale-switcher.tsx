"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { localeMeta, locales, switchLocalePath, type Locale } from "@/shared/i18n/config";
import { cn } from "@/shared/lib/cn";

type Props = {
  current: Locale;
  label: string;
  /** "dark" for use on wine or plum surfaces. */
  tone?: "light" | "dark";
  /** Short codes ("EN | FA") for the header; the accessible name stays the language's own name. */
  compact?: boolean;
  /** At least 44px per link, with the Persian font for the Persian name on a Latin page. Off in the store. */
  touch?: boolean;
};

function Links({ current, label, tone = "light", compact, touch, pathname }: Props & { pathname: string }) {
  return (
    <nav aria-label={label}>
      <ul dir={compact ? "ltr" : undefined} className={cn("flex items-center text-sm", compact ? "divide-x divide-espresso/25 text-xs" : "gap-4")}>
        {locales.map((locale) => {
          const active = locale === current;
          return (
            <li key={locale} className={compact ? "px-2" : undefined}>
              <Link
                href={switchLocalePath(pathname, locale)}
                // The proxy saves the locale of every request, so prefetching the other language
                // would overwrite the visitor's choice before they make one.
                prefetch={false}
                hrefLang={localeMeta[locale].intl}
                lang={locale}
                aria-label={compact ? localeMeta[locale].nativeName : undefined}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "link-underline py-1",
                  touch && "inline-flex min-h-11 min-w-11 items-center justify-center [&:lang(fa)]:font-(family-name:--font-persian)",
                  tone === "dark"
                    ? active
                      ? "text-ivory"
                      : "text-champagne-soft hover:text-ivory"
                    : active
                      ? "text-ink"
                      : "text-muted hover:text-ink",
                )}
              >
                {compact ? locale.toUpperCase() : localeMeta[locale].nativeName}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function LinksForCurrentPath(props: Props) {
  return <Links {...props} pathname={usePathname() ?? `/${props.current}`} />;
}

/**
 * `usePathname` is runtime data on routes with dynamic params (the product route), so it is read
 * inside a Suspense boundary. The fallback is the same markup pointing at each locale's home, so
 * the switcher is never empty and nothing shifts when the real path arrives.
 */
export function LocaleSwitcher(props: Props) {
  return (
    <Suspense fallback={<Links {...props} pathname={`/${props.current}`} />}>
      <LinksForCurrentPath {...props} />
    </Suspense>
  );
}
