import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container } from "@/shared/ui";
import { collectionName, collections } from "./categories";
import { FooterServices } from "./footer-services";
import { LocaleSwitcher } from "./locale-switcher";

/** 44px touch target; espresso on ivory is 13:1. */
const linkClass = "link-underline inline-flex min-h-11 items-center text-sm text-espresso hover:text-wine";
const headingClass = "eyebrow border-b border-champagne/50 pb-3 font-semibold text-wine";

/**
 * Footer: an independent rounded panel on the ivory canvas, so the page never jumps from a
 * coloured section straight into a coloured footer. Only real destinations are listed; contact
 * details, social networks and legal information stay out until the business supplies them.
 */
export async function SiteFooter() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const { footer } = dict;

  return (
    <footer className="mt-auto bg-ivory">
      <Container className="py-8 sm:py-12">
        <div className="rounded-panel border border-sand bg-white/70 px-6 py-10 shadow-[0_10px_30px_-12px_rgb(48_35_33/0.14)] sm:px-10 sm:py-12 lg:px-14">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12 lg:gap-12">
            <div className="sm:col-span-2 lg:col-span-5">
              <p className="font-display text-headline text-wine">{dict.brand.name}</p>
              <p className="mt-1 font-display text-title text-espresso">{dict.brand.slogan}</p>
              <span className="mt-4 flex items-center gap-1.5" aria-hidden="true">
                <span className="h-0.5 w-10 bg-champagne" />
                <span className="size-1.5 rotate-45 bg-plum" />
              </span>
              <p className="mt-5 max-w-sm text-sm leading-relaxed text-stone-ink">{footer.blurb}</p>
            </div>

            <nav aria-label={footer.shopTitle} className="lg:col-span-2">
              <p className={headingClass}>{footer.shopTitle}</p>
              <ul className="mt-3">
                {collections.map(({ slug }) => (
                  <li key={slug}>
                    <Link href={`/${locale}/${slug}`} className={linkClass}>
                      {collectionName(dict, slug)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label={footer.accountTitle} className="lg:col-span-2">
              <p className={headingClass}>{footer.accountTitle}</p>
              <ul className="mt-3">
                <li>
                  <Link href={`/${locale}/account`} className={linkClass}>
                    {dict.nav.account}
                  </Link>
                </li>
                <li>
                  <Link href={`/${locale}/cart`} className={linkClass}>
                    {dict.nav.bag}
                  </Link>
                </li>
              </ul>
            </nav>

            <nav aria-label={footer.houseTitle} className="sm:col-span-2 lg:col-span-3">
              <p className={headingClass}>{footer.houseTitle}</p>
              <ul className="mt-3">
                <li>
                  <Link href={`/${locale}#house`} className={linkClass}>
                    {footer.ourStory}
                  </Link>
                </li>
                <li>
                  <Link href={`/${locale}#experience`} className={linkClass}>
                    {footer.experience}
                  </Link>
                </li>
              </ul>
            </nav>
          </div>

          <Suspense fallback={null}>
            <FooterServices locale={locale} dict={dict} />
          </Suspense>

          <div className="mt-10 flex flex-col gap-3 border-t border-sand pt-6 text-xs text-stone-ink sm:flex-row sm:items-center sm:justify-between">
            <p>
              © {dict.brand.name}. {footer.rights}
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <LocaleSwitcher current={locale} label={dict.nav.languageSwitch} />
              <p>{footer.note}</p>
            </div>
          </div>
        </div>
      </Container>
    </footer>
  );
}
