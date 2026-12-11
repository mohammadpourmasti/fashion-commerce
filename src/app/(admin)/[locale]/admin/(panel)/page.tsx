import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { AdminSectionKey } from "@/composition/admin-sections";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { AdminFrame } from "../_components/admin-frame";
import { AdminLoading } from "../_components/admin-loading";
import { AdminState } from "../_components/admin-state";
import { adminCard, PageHeader, StatusBadge } from "../_components/admin-ui";
import { AdminUnavailable } from "../_components/admin-unavailable";
import { requireStaff } from "../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).admin.overview.title };
}

/** The colour of each section's card (see .admin-wash). Decoration only: it carries no meaning. */
const tones: Record<AdminSectionKey, "wine" | "plum" | "champagne" | "rose" | "stone"> = {
  products: "wine",
  discounts: "rose",
  taxonomy: "plum",
  media: "champagne",
  staff: "rose",
  audit: "stone",
};

/** Sections that have no page of their own yet. */
const NOT_BUILT: ReadonlySet<AdminSectionKey> = new Set(["staff", "audit"]);

/** Lists the sections this person may open. No figures are shown until there is real data behind them. */
async function Overview() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  if (access.sections.length === 0) {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        <AdminState title={copy.noAccess.title} body={copy.noAccess.body} />
      </AdminFrame>
    );
  }
  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="overview">
      <PageHeader eyebrow={copy.title} title={copy.overview.title} intro={copy.overview.intro} />
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {access.sections.map((key) => (
          <li key={key} data-tone={tones[key]} className={`${adminCard} admin-wash relative flex flex-col gap-3 p-6 transition duration-300 hover:border-champagne has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-espresso`}>
            <h2 className="flex items-center justify-between gap-4 text-title">
              {/* The link covers the whole card, and its name is the section's name alone. */}
              <Link href={`/${locale}/admin/${key}`} prefetch={false} className="after:absolute after:inset-0 after:rounded-card focus-visible:outline-none">
                {copy.sections[key]}
              </Link>
              <span aria-hidden="true" className="text-wine rtl:-scale-x-100">→</span>
            </h2>
            <p className="text-sm text-espresso-soft">{copy.sectionHints[key]}</p>
            {NOT_BUILT.has(key) ? (
              <p className="mt-auto pt-2">
                <StatusBadge>{copy.comingLater}</StatusBadge>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </AdminFrame>
  );
}

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Overview />
    </Suspense>
  );
}
