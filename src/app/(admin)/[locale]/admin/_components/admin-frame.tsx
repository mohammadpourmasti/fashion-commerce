import Link from "next/link";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/app/[locale]/_components/locale-switcher";
import type { AdminSectionKey } from "@/composition/admin-sections";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { renewSessionAction, signOutAction } from "../_lib/actions";
import type { StaffAccess } from "../_lib/request";
import { ChangeCopyProvider } from "./action-form";
import { AdminSidebar } from "./admin-sidebar";
import { SessionRenewal } from "./session-renewal";
import { SignOutForm } from "./sign-out-form";

type Props = {
  locale: Locale;
  dict: Dictionary;
  /** "simple" is for pages outside the panel (sign-in, error): a bar on top and centred content. */
  variant?: "panel" | "simple";
  /** Left out until access is known, and for visitors without it: then no menu and no name are rendered. */
  access?: StaffAccess;
  /** "account" is the person's own page: it is not a section and needs no role. */
  current?: AdminSectionKey | "overview" | "account";
  /** While access is checked: narrow screens show the brand alone, as tall as the bar that follows. */
  busy?: boolean;
  children: ReactNode;
};

/** "dark" is for the wine side panel; the sign-in and error pages keep a light header. */
type Tone = "light" | "dark";

function Brand({ dict, tone = "dark" }: { dict: Dictionary; tone?: Tone }) {
  return (
    <p className="min-w-0">
      {/* The outer span follows the page's direction, so both lines align; only the name is left to right. */}
      <span className="block">
        <span lang="en" dir="ltr" className={cn("inline-block font-(family-name:--font-latin-display) text-title tracking-[0.2em]", tone === "dark" ? "text-ivory" : "text-wine")}>
          {dict.brand.wordmark}
        </span>
      </span>
      <span className={cn("mt-1 block text-xs", tone === "dark" ? "text-champagne-soft" : "text-muted")}>{dict.admin.title}</span>
    </p>
  );
}

function SiteLinks({ locale, dict, tone = "dark" }: { locale: Locale; dict: Dictionary; tone?: Tone }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
      <LocaleSwitcher current={locale} label={dict.nav.languageSwitch} tone={tone} touch />
      <Link href={`/${locale}`} prefetch={false} className={cn("link-underline inline-flex min-h-11 items-center", tone === "dark" ? "text-champagne-soft hover:text-ivory" : "text-muted hover:text-ink")}>
        {dict.admin.backToStore}
      </Link>
    </div>
  );
}

/** The Command Center's frame: brand, the sections the person may open, their account and the language. */
export function AdminFrame({ locale, dict, variant = "panel", access, current, busy, children }: Props) {
  const copy = dict.admin;
  // Someone with no role has no menu, except on their own page, which needs a way back.
  const links = access && (access.sections.length || current === "account")
    ? [
        { key: "overview" as const, href: `/${locale}/admin`, label: copy.overview.title },
        ...access.sections.map((key) => ({ key, href: `/${locale}/admin/${key}`, label: copy.sections[key] })),
      ]
    : [];

  const skip = (
    <a href="#main" className="sr-only rounded-control focus:not-sr-only focus:absolute focus:start-4 focus:top-2 focus:z-50 focus:bg-ivory focus:px-4 focus:py-2 focus:text-espresso focus:shadow-lg">
      {dict.nav.skip}
    </a>
  );

  if (variant === "simple") {
    return (
      <>
        {skip}
        <header className="admin-bar border-b border-champagne-soft bg-white">
          <div className="mx-auto flex w-full max-w-page flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-8">
            <Brand dict={dict} tone="light" />
            <SiteLinks locale={locale} dict={dict} tone="light" />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-page flex-1 flex-col justify-center px-4 py-10 focus:outline-none sm:px-8">
          {children}
        </main>
      </>
    );
  }

  const content = (
    <>
      {links.length ? (
        <nav aria-label={copy.navLabel} className="px-4 py-4 sm:px-6 lg:px-4 lg:py-0">
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.key}>
                <Link
                  href={link.href}
                  // Pages check access on the server each time; there is nothing to fetch ahead.
                  prefetch={false}
                  aria-current={link.key === current ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-control px-4 text-sm transition-colors duration-300",
                    link.key === current ? "bg-ivory font-medium text-wine forced-colors:underline" : "text-ivory hover:bg-white/10",
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <div className="mt-auto space-y-3 border-t border-ivory/20 px-4 py-5 sm:px-6">
        {access ? (
          <>
            {/* min-w-0 and break-words let a long email wrap instead of widening the page. */}
            <p className="min-w-0 text-sm break-words">
              <span className="block text-xs text-champagne-soft">{copy.signedInAs}</span>
              <bdi className="font-(family-name:--font-persian) font-medium">{access.name}</bdi>
            </p>
            <Link href={`/${locale}/admin/account`} prefetch={false} aria-current={current === "account" ? "page" : undefined} className={cn(
                "-mx-3 flex min-h-11 items-center rounded-control px-3 text-sm transition-colors duration-300",
                current === "account" ? "bg-ivory font-medium text-wine forced-colors:underline" : "text-ivory hover:bg-white/10",
              )}
            >
              {copy.account.link}
            </Link>
            <SignOutForm action={signOutAction} locale={locale} copy={{ signOut: copy.signOut, signingOut: copy.signingOut, signOutFailed: copy.signOutFailed }} />
          </>
        ) : null}
        <SiteLinks locale={locale} dict={dict} />
      </div>
    </>
  );

  return (
    <>
      {skip}
      <div className="flex flex-1 flex-col lg:flex-row">
        {access ? (
          <AdminSidebar brand={<Brand dict={dict} />} menuLabel={copy.menu}>
            {content}
          </AdminSidebar>
        ) : (
          // Without access there is nothing to put behind a button, so everything stays visible.
          <header className="flex flex-col p-4 pb-0 lg:w-72 lg:shrink-0 lg:pe-0 lg:pb-4">
            <div className="admin-rail flex flex-1 flex-col rounded-panel">
              <div className="px-4 py-3 sm:px-6 lg:py-8">
                <Brand dict={dict} />
              </div>
              <div className={cn(busy ? "hidden lg:flex" : "flex", "flex-1 flex-col")}>{content}</div>
            </div>
          </header>
        )}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-8 focus:outline-none sm:px-8 lg:px-12 lg:py-12">
          <div className="max-w-5xl">
            <ChangeCopyProvider copy={{ failed: copy.changes.failed, unavailable: copy.changes.unavailable }}>{children}</ChangeCopyProvider>
          </div>
        </main>
      </div>
      {access?.renewalDue ? <SessionRenewal renew={renewSessionAction} /> : null}
    </>
  );
}
