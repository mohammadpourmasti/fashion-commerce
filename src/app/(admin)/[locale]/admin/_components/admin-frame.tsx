import Link from "next/link";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/app/[locale]/_components/locale-switcher";
import type { AdminSectionKey } from "@/composition/admin-sections";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { Container } from "@/shared/ui";
import { renewSessionAction, signOutAction } from "../_lib/actions";
import type { StaffAccess } from "../_lib/request";
import { SessionRenewal } from "./session-renewal";
import { SignOutForm } from "./sign-out-form";

type Props = {
  locale: Locale;
  dict: Dictionary;
  /** Left out until access is known, and for visitors without it: then no menu and no name are rendered. */
  access?: StaffAccess;
  current?: AdminSectionKey | "overview";
  children: ReactNode;
};

/** The Command Center's frame: brand, language, the signed-in person and the sections they may open. */
export function AdminFrame({ locale, dict, access, current, children }: Props) {
  const copy = dict.admin;
  const links = access?.sections.length
    ? [
        { key: "overview" as const, href: `/${locale}/admin`, label: copy.overview.title },
        ...access.sections.map((key) => ({ key, href: `/${locale}/admin/${key}`, label: copy.sections[key] })),
      ]
    : [];

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-2 focus:z-50 focus:bg-espresso focus:px-4 focus:py-2 focus:text-ivory">
        {dict.nav.skip}
      </a>
      <header className="border-b border-line bg-white">
        <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
          <p className="text-lead font-medium">
            <span lang="en" className="tracking-wide">{dict.brand.wordmark}</span>
            <span aria-hidden="true" className="px-2 text-stone">/</span>
            <span className="text-muted">{copy.title}</span>
          </p>
          {/* min-w-0 here and on the name lets a long email wrap instead of widening the page. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <LocaleSwitcher current={locale} label={dict.nav.languageSwitch} touch />
            <Link href={`/${locale}`} prefetch={false} className="link-underline inline-flex min-h-11 items-center">{copy.backToStore}</Link>
            {access ? (
              <>
                <p className="min-w-0 break-words text-muted">
                  {copy.signedInAs} <bdi className="font-(family-name:--font-persian) font-medium text-ink">{access.name}</bdi>
                </p>
                <SignOutForm action={signOutAction} locale={locale} copy={{ signOut: copy.signOut, signingOut: copy.signingOut, signOutFailed: copy.signOutFailed }} />
              </>
            ) : null}
          </div>
        </Container>
      </header>
      <Container className="flex flex-1 flex-col gap-8 py-8 lg:flex-row lg:gap-12 lg:py-12">
        {links.length ? (
          <nav aria-label={copy.navLabel} className="lg:w-60 lg:shrink-0">
            <ul className="flex flex-wrap gap-2 lg:flex-col">
              {links.map((link) => (
                <li key={link.key}>
                  <Link
                    href={link.href}
                    // Pages check access on the server each time; there is nothing to fetch ahead.
                    prefetch={false}
                    aria-current={link.key === current ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center border-s-2 px-4 text-sm transition-colors",
                      link.key === current ? "border-espresso bg-sand font-medium" : "border-line hover:border-espresso",
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
          {children}
        </main>
      </Container>
      {access?.renewalDue ? <SessionRenewal renew={renewSessionAction} /> : null}
    </>
  );
}
