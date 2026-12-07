import type { Metadata } from "next";
import { Suspense } from "react";
import { demoStoreEnabled } from "@/app/[locale]/_components/shop/demo-enabled";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink } from "@/shared/ui";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { SampleProducts } from "../../_components/sample-products";
import { authorizeSection, loadAccess, requireStaff } from "../../_lib/request";

type Params = PageProps<"/[locale]/admin/[section]">["params"];

/**
 * Names the section, so moving between sections is announced, but only to someone who may open it.
 * Everyone else gets the same general title, whether the section exists or not. It reads the access
 * already loaded for this request; asking for authorization here would log each refusal twice.
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const [{ section: key }, dict, loaded] = await Promise.all([params, getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" ? loaded.access.sections.find((section) => section === key) : undefined;
  return { title: allowed ? dict.admin.sections[allowed] : { absolute: dict.admin.title } };
}

/** One section. Access is checked here, whatever the menu showed. The tools themselves come in later stages. */
async function Section({ params }: { params: Params }) {
  const [{ section: key }, locale, dict, access] = await Promise.all([params, getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin;
  const back = <ButtonLink href={`/${locale}/admin`} prefetch={false} variant="secondary" className="rounded-control">{copy.backToOverview}</ButtonLink>;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const result = await authorizeSection(access, key);
  if (result.status === "unavailable") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  if (result.status !== "allowed") {
    const text = { denied: copy.denied, missing: copy.notFound }[result.status];
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        <AdminState title={text.title} body={text.body} action={back} />
      </AdminFrame>
    );
  }
  const samples = result.section.key === "products" && demoStoreEnabled();
  return (
    <AdminFrame locale={locale} dict={dict} access={access} current={result.section.key}>
      <AdminState title={copy.sections[result.section.key]} status={copy.pending.title} body={copy.pending.body} action={back} compact={samples} />
      {samples ? <SampleProducts locale={locale} dict={dict} /> : null}
    </AdminFrame>
  );
}

export default function AdminSectionPage({ params }: PageProps<"/[locale]/admin/[section]">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Section params={params} />
    </Suspense>
  );
}
