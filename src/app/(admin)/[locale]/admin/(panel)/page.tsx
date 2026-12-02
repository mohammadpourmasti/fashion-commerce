import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Heading } from "@/shared/ui";
import { AdminFrame } from "../_components/admin-frame";
import { AdminLoading } from "../_components/admin-loading";
import { AdminState } from "../_components/admin-state";
import { AdminUnavailable } from "../_components/admin-unavailable";
import { requireStaff } from "../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).admin.overview.title };
}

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
      <Heading as="h1">{copy.overview.title}</Heading>
      <p className="mt-4 text-muted">{copy.overview.intro}</p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {access.sections.map((key) => (
          <li key={key}>
            <Link href={`/${locale}/admin/${key}`} prefetch={false} className="flex min-h-24 items-center justify-between gap-4 border border-line bg-white p-6 text-title transition-colors hover:border-espresso">
              {copy.sections[key]}
              <span aria-hidden="true" className="text-muted rtl:-scale-x-100">→</span>
            </Link>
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
