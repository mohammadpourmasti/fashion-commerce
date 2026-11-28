import Link from "next/link";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { ArrowIcon } from "./icons";

const control = "inline-flex min-h-11 items-center gap-2 rounded-hairline border px-5 text-sm font-medium transition-colors";

/**
 * Previous / next for a collection. Links keep the locale and collection path; page 1 has no query.
 * An unavailable direction stays visible but is not a link. Renders nothing for a single page.
 */
export function Pagination({
  basePath,
  page,
  totalPages,
  locale,
  dict,
}: {
  basePath: string;
  page: number;
  totalPages: number;
  locale: Locale;
  dict: Dictionary;
}) {
  if (totalPages <= 1) return null;
  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  const href = (n: number) => (n <= 1 ? basePath : `${basePath}?page=${n}`);
  const { previous, next, page: pageLabel, pageOf, pagination } = dict.categoryPage;

  const previousContent = (
    <>
      <span className="inline-flex rotate-180">
        <ArrowIcon />
      </span>
      {previous}
    </>
  );
  const nextContent = (
    <>
      {next}
      <ArrowIcon />
    </>
  );

  return (
    <nav aria-label={pagination} className="mt-14 flex items-center justify-between gap-4 border-t border-line pt-8">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" className={cn(control, "border-espresso text-espresso hover:bg-espresso hover:text-ivory")}>
          {previousContent}
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(control, "border-line text-stone")}>
          {previousContent}
        </span>
      )}
      <p className="text-sm text-stone-ink" aria-live="polite">
        {pageLabel} {number.format(page)} {pageOf} {number.format(totalPages)}
      </p>
      {page < totalPages ? (
        <Link href={href(page + 1)} rel="next" className={cn(control, "border-espresso text-espresso hover:bg-espresso hover:text-ivory")}>
          {nextContent}
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(control, "border-line text-stone")}>
          {nextContent}
        </span>
      )}
    </nav>
  );
}
