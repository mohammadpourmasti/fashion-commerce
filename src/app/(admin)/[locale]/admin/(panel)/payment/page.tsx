import type { Metadata } from "next";
import { Suspense } from "react";
import { getPaymentSettings } from "@/composition/store";
import type { PaymentSettings } from "@/modules/commerce";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { Field, PageHeader, Panel, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { savePaymentAction } from "../../_lib/order-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("payment");
  return { title: allowed ? dict.admin.sections.payment : { absolute: dict.admin.title } };
}

/** The card shoppers pay to, the shipping fee and the switch that opens ordering (ADR-048). */
async function Payment() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.payment;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "payment");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  let settings: PaymentSettings | null;
  try {
    settings = await getPaymentSettings().get(access.context);
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="payment">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const open = settings?.enabled === true;
  const smsReady = getPaymentSettings().smsConfigured;
  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="payment">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.payment} intro={copy.intro} />
      <Panel id="payment-settings" title={copy.form} className="mt-10">
        <p className="mb-5">
          <StatusBadge className={open ? "border-wine text-wine" : undefined}>{open ? copy.open : copy.closed}</StatusBadge>
        </p>
        {/* Keyed by version: after a save the fields show what was stored. */}
        <ActionForm key={settings?.version ?? 0} action={savePaymentAction} locale={locale} className="max-w-xl space-y-4">
          <input type="hidden" name="version" value={settings?.version ?? 0} />
          <Field label={copy.cardNumber} name="cardNumber" defaultValue={settings?.cardNumber ?? ""} required dir="ltr" inputMode="numeric" maxLength={32} autoComplete="off" hint={copy.cardHint} />
          <Field label={copy.holderName} name="holderName" defaultValue={settings?.holderName ?? ""} required dir="auto" maxLength={120} hint={copy.holderHint} />
          <Field label={copy.bankName} name="bankName" defaultValue={settings?.bankName ?? ""} dir="auto" maxLength={120} />
          <Field label={copy.shipping} name="shipping" defaultValue={settings ? String(Math.round(settings.shippingMinor / 10)) : ""} dir="ltr" inputMode="numeric" maxLength={20} hint={copy.shippingHint} />
          <Field label={copy.contact} name="contact" defaultValue={settings?.contact ?? ""} dir="auto" maxLength={200} hint={copy.contactHint} />
          <Field label={copy.notifyPhone} name="notifyPhone" defaultValue={settings?.notifyPhone ?? ""} dir="ltr" maxLength={20} autoComplete="off" hint={smsReady ? copy.notifyHint : copy.smsMissing} />
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line bg-white p-3 text-sm has-checked:border-wine has-checked:bg-ivory has-disabled:opacity-60">
            <input type="checkbox" name="verifyPhone" value="yes" defaultChecked={settings?.verifyPhone === true} disabled={!smsReady && settings?.verifyPhone !== true} className="mt-0.5 size-4 accent-wine" />
            <span>
              <span className="block font-medium">{copy.verifyPhone}</span>
              <span className="mt-1 block text-xs text-muted">{copy.verifyHint}</span>
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line bg-white p-3 text-sm has-checked:border-wine has-checked:bg-ivory">
            <input type="checkbox" name="enabled" value="yes" defaultChecked={open} className="mt-0.5 size-4 accent-wine" />
            <span>
              <span className="block font-medium">{copy.enabled}</span>
              <span className="mt-1 block text-xs text-muted">{copy.enabledHint}</span>
            </span>
          </label>
          <FormButton label={copy.save} pendingLabel={dict.admin.changes.saving} />
        </ActionForm>
      </Panel>
    </AdminFrame>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Payment />
    </Suspense>
  );
}
