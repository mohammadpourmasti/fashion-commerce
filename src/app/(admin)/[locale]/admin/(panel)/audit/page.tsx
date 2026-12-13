import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getIdentity, type AuditPage } from "@/modules/identity";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { PageHeader, Panel, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { describeAudit } from "../../_lib/audit-text";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("audit");
  return { title: allowed ? dict.admin.sections.audit : { absolute: dict.admin.title } };
}

const link = "inline-flex min-h-11 items-center text-sm text-wine underline underline-offset-4 hover:no-underline";

async function Audit({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [locale, dict, access, query] = await Promise.all([getLocale(), getDictionary(), requireStaff(), searchParams]);
  const copy = dict.admin.audit;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "audit");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  const before = typeof query.before === "string" ? query.before : undefined;
  let page: AuditPage;
  try {
    page = await getIdentity().auditLog.list(access.context, { before });
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="audit">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const when = new Intl.DateTimeFormat(localeMeta[locale].intl, { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Tehran" });
  const badge: Record<string, string | undefined> = { success: undefined, failure: "border-wine text-wine", denied: "border-wine text-wine", throttled: "border-wine text-wine" };

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="audit">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.audit} intro={copy.intro} />
      <Panel id="audit-list" title={before ? copy.olderList : copy.list} className="mt-10">
        {page.entries.length === 0 ? (
          <p className="text-sm text-muted">{copy.empty}</p>
        ) : (
          <ol className="divide-y divide-champagne-soft">
            {page.entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0 flex-1">
                  {/* The paragraph keeps the page's direction; each name inside is isolated by the sentence itself. A
                      surrounding <bdi> would take its direction from a leading email and reorder a Persian sentence. */}
                  <p className="text-sm break-words">{describeAudit(entry, dict, locale)}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    <time dateTime={entry.occurredAt.toISOString()}>{when.format(entry.occurredAt)}</time>
                  </p>
                </div>
                <StatusBadge className={badge[entry.outcome]}>{copy.outcomes[entry.outcome]}</StatusBadge>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6">
          {page.next ? (
            <Link href={`/${locale}/admin/audit?before=${encodeURIComponent(page.next)}`} prefetch={false} className={link}>
              {copy.older}
            </Link>
          ) : null}
          {before ? (
            <Link href={`/${locale}/admin/audit`} prefetch={false} className={link}>
              {copy.newest}
            </Link>
          ) : null}
        </div>
      </Panel>
    </AdminFrame>
  );
}

export default function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}
