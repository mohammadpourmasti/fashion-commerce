import Link from "next/link";
import { Suspense } from "react";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container } from "@/shared/ui";
import { collectionName, collections } from "./categories";
import { HeaderNav } from "./header-nav";
import { AccountIcon, BagIcon, HeartIcon } from "./icons";
import { BagCount } from "./shop/bag-count";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileNav } from "./mobile-nav";
import { SearchEntry, searchToggleProps } from "./search-entry";
import { SearchToggle } from "./search-toggle";

const iconLink = "size-11 items-center justify-center transition-colors hover:text-stone-ink";

/**
 * Sticky header. Account and bag are visual entry points to honest empty-state pages; search is a
 * visual panel. None of them fakes a backend.
 */
export async function SiteHeader() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const items = [
    { href: `/${locale}`, label: dict.nav.home },
    ...collections.map(({ slug }) => ({ href: `/${locale}/${slug}`, label: collectionName(dict, slug) })),
    { href: `/${locale}#house`, label: dict.nav.about },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-espresso/10 bg-ivory/80 text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-2 focus:z-50 focus:bg-espresso focus:px-4 focus:py-2 focus:text-ivory"
      >
        {dict.nav.skip}
      </a>
      <Container className="grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-1 min-[390px]:gap-4 sm:h-20">
        <div className="flex items-center">
          <MobileNav
            items={items}
            menuLabel={dict.nav.menu}
            closeLabel={dict.nav.closeMenu}
            navLabel={dict.nav.label}
          >
            <div className="flex items-end justify-between gap-6">
              <div>
                <p className="eyebrow mb-4">{dict.footer.languageTitle}</p>
                <LocaleSwitcher current={locale} label={dict.nav.languageSwitch} />
              </div>
              <Link href={`/${locale}/wishlist`} aria-label={dict.nav.wishlist} className="inline-flex size-11 items-center justify-center border border-line">
                <HeartIcon />
              </Link>
              <Link
                href={`/${locale}/account`}
                className="inline-flex min-h-11 items-center gap-2 border border-line px-4 text-sm text-espresso transition-colors hover:text-stone-ink"
              >
                <AccountIcon />
                {dict.nav.account}
              </Link>
            </div>
          </MobileNav>
          <Suspense fallback={<SearchToggle {...searchToggleProps(dict)} />}>
            <SearchEntry locale={locale} dict={dict} />
          </Suspense>
          <div className="ms-4 2xl:ms-8">
            <HeaderNav items={items} label={dict.nav.label} />
          </div>
        </div>

        {/* Minimal wordmark: spaced Latin capitals with the Persian reading beneath. The Latin span
            pads its start by the letter-spacing so the optical centre stays on the axis. */}
        <Link href={`/${locale}`} className="flex flex-col items-center text-center leading-none text-espresso" aria-label={`${dict.brand.wordmark} — ${dict.brand.wordmarkLocal}`}>
          <span dir="ltr" lang="en" className="ps-[0.14em] font-[family-name:var(--font-latin-display)] text-base font-medium tracking-[0.14em] min-[360px]:ps-[0.2em] min-[360px]:text-[1.125rem] min-[360px]:tracking-[0.2em] min-[390px]:ps-[0.34em] min-[390px]:text-[1.375rem] min-[390px]:tracking-[0.34em] sm:text-[1.75rem]">
            {dict.brand.wordmark}
          </span>
          <span lang="fa" className="mt-2 font-[family-name:var(--font-persian)] text-[0.8125rem] font-medium tracking-normal text-stone-ink sm:mt-2 sm:text-sm">
            {dict.brand.wordmarkLocal}
          </span>
        </Link>

        <div className="flex items-center justify-end sm:gap-1">
          <div className="me-3 hidden lg:block">
            <LocaleSwitcher current={locale} label={dict.nav.languageSwitch} compact />
          </div>
          <Link href={`/${locale}/account`} aria-label={dict.nav.account} className={`${iconLink} hidden sm:inline-flex`}>
            <AccountIcon />
          </Link>
          <Link href={`/${locale}/wishlist`} aria-label={dict.nav.wishlist} className={`${iconLink} hidden sm:inline-flex`}>
            <HeartIcon />
          </Link>
          <Link href={`/${locale}/cart`} aria-label={dict.nav.bag} className={`${iconLink} inline-flex gap-1 sm:-me-2`}>
            <BagIcon />
            <span aria-hidden="true"><BagCount intl={localeMeta[locale].intl} /></span>
          </Link>
        </div>
      </Container>
    </header>
  );
}
