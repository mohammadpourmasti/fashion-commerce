import type { Metadata } from "next";
import { Suspense } from "react";
import { getIdentity, PASSWORD_MIN_LENGTH } from "@/modules/identity";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { Field, PageHeader, Panel } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { changePasswordAction } from "../../_lib/account-actions";
import { loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  return { title: loaded.status === "staff" ? dict.admin.account.title : { absolute: dict.admin.title } };
}

/** The person's own page. It needs a signed-in staff member and no role: it touches only their account. */
async function Account() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.account;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  let email: string;
  try {
    const self = await getIdentity().users.getSelf(access.context);
    if (!self) throw new Error("the signed-in account could not be read");
    email = self.email;
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="account">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const min = new Intl.NumberFormat(localeMeta[locale].intl).format(PASSWORD_MIN_LENGTH);
  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="account">
      <PageHeader eyebrow={dict.admin.title} title={copy.title} intro={copy.intro} />
      <Panel id="account-password" title={copy.link} className="mt-10 max-w-xl">
        <p className="mb-4 text-sm break-words">
          <span className="text-muted">{copy.signedInAs}: </span>
          <bdi dir="ltr">{email}</bdi>
        </p>
        <ActionForm action={changePasswordAction} locale={locale} resetOnSuccess className="space-y-3">
          {/* Tells a password manager which account's password is being changed. */}
          <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
          <Field label={copy.current} name="currentPassword" type="password" required dir="ltr" autoComplete="current-password" />
          <Field label={copy.next} name="newPassword" type="password" required dir="ltr" autoComplete="new-password" hint={copy.hint.replace("{count}", min)} />
          <Field label={copy.repeat} name="repeatPassword" type="password" required dir="ltr" autoComplete="new-password" />
          <FormButton label={copy.save} pendingLabel={dict.admin.changes.saving} />
        </ActionForm>
      </Panel>
    </AdminFrame>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Account />
    </Suspense>
  );
}
