import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { getCatalog } from "@/composition/catalog";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { thumbKeyOf } from "@/shared/storage/storage";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { PageHeader, Panel } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("media");
  return { title: allowed ? dict.admin.sections.media : { absolute: dict.admin.title } };
}

/** Every uploaded picture and how many products use it. Pictures are added on each product's page. */
async function Library() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.media;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "media");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }
  let assets;
  try {
    assets = await getCatalog().media.listAssets(access.context);
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="media">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="media">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.media} intro={copy.intro} />
      <Panel id="library" title={copy.library} className="mt-10">
        {assets.length === 0 ? (
          <p className="text-sm text-muted">{copy.empty}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {assets.map((asset) => (
              <li key={asset.id} className="rounded-card border border-champagne-soft p-2">
                <Image src={`/media/${thumbKeyOf(asset.storageKey)}`} alt="" width={240} height={240} unoptimized className="aspect-square w-full rounded-control bg-sand object-cover" />
                <p className="mt-2 text-xs text-muted">
                  {number.format(asset.width)} × {number.format(asset.height)} · {copy.usedBy.replace("{count}", number.format(asset.products))}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 text-sm">
          <Link href={`/${locale}/admin/products`} prefetch={false} className="text-wine underline underline-offset-4">
            {copy.toProducts}
          </Link>
        </p>
      </Panel>
    </AdminFrame>
  );
}

export default function MediaPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Library />
    </Suspense>
  );
}
