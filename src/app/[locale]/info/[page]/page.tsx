import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container, Heading } from "@/shared/ui";
import { Breadcrumb } from "../../_components/breadcrumb";
import { isInfoPage } from "../../_components/info-pages";
import { ServiceNav } from "../../_components/service-nav";
import { demoStoreEnabled } from "../../_components/shop/demo-enabled";

/** Drafts are never indexed. */
export const metadata: Metadata = { robots: { index: false } };

/**
 * A customer-care page. Only facts about the sample shop are stated; everything the business has
 * not decided says so, and the whole set stays hidden in production (ADR-036).
 */
async function Content({ params }: { params: PageProps<"/[locale]/info/[page]">["params"] }) {
  await connection();
  const [{ page }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()]);
  if (!demoStoreEnabled() || !isInfoPage(page)) notFound();
  const { title, intro, sections } = dict.info.pages[page];

  return (
    <Container className="py-8 sm:py-12">
      <Breadcrumb label={dict.nav.breadcrumb} items={[{ label: dict.nav.home, href: `/${locale}` }, { label: title }]} />
      <div className="mt-8 grid gap-10 lg:grid-cols-[14rem_minmax(0,42rem)] lg:gap-16">
        <aside className="order-2 lg:order-1">
          <ServiceNav locale={locale} dict={dict} current={page} className="flex flex-col border-t border-espresso/15" linkClassName="border-b border-espresso/15 py-3" />
        </aside>
        <article className="order-1 lg:order-2">
          <Heading as="h1" level="headline" className="text-espresso">{title}</Heading>
          <p className="mt-5 border border-champagne/60 bg-sand/60 px-4 py-3 text-sm text-espresso">{dict.info.draftNote}</p>
          <p className="mt-6 text-lead text-espresso-soft">{intro}</p>
          {sections.map((section) => (
            <section key={section.heading} className="mt-7 border-t border-espresso/15 pt-5">
              <h2 className="font-medium text-espresso">{section.heading}</h2>
              {section.lines.map((line) => (
                <p key={line} className="mt-2 text-sm leading-relaxed text-stone-ink">{line}</p>
              ))}
            </section>
          ))}
        </article>
      </div>
    </Container>
  );
}

export default function InfoPageRoute(props: PageProps<"/[locale]/info/[page]">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Content params={props.params} />
    </Suspense>
  );
}
