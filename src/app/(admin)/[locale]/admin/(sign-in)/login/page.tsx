import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { AdminFrame } from "../../_components/admin-frame";
import { adminCard, PageHeader } from "../../_components/admin-ui";
import { LoginForm } from "../../_components/login-form";
import { signInAction } from "../../_lib/actions";
import { loadAccess } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).admin.login.title };
}

/** Someone who is already signed in goes straight to the overview. */
async function SkipWhenSignedIn() {
  const [locale, loaded] = await Promise.all([getLocale(), loadAccess()]);
  if (loaded.status === "staff") redirect(`/${locale}/admin`);
  return null;
}

/** The form is static, so it appears at once and does not depend on the session check. */
export default async function AdminLoginPage() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const copy = dict.admin.login;
  return (
    <AdminFrame locale={locale} dict={dict} variant="simple">
      <Suspense fallback={null}>
        <SkipWhenSignedIn />
      </Suspense>
      <div className={`${adminCard} mx-auto w-full max-w-md px-5 py-8 sm:px-10 sm:py-10`}>
        <PageHeader eyebrow={dict.admin.title} title={copy.title} intro={copy.intro} />
        <LoginForm action={signInAction} locale={locale} copy={copy} />
      </div>
    </AdminFrame>
  );
}
