import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getOrders } from "@/composition/store";
import { COMMERCE_PERMISSIONS, type StaffOrder } from "@/modules/commerce";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { formatMoney, money } from "@/shared/money/money";
import { ActionForm, FormButton } from "../../../_components/action-form";
import { AdminFrame } from "../../../_components/admin-frame";
import { AdminLoading } from "../../../_components/admin-loading";
import { AdminState } from "../../../_components/admin-state";
import { PageHeader, Panel, StatusBadge } from "../../../_components/admin-ui";
import { AdminUnavailable } from "../../../_components/admin-unavailable";
import { cancelOrderAction, confirmOrderAction, shipOrderAction } from "../../../_lib/order-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../../_lib/request";

type Params = PageProps<"/[locale]/admin/orders/[id]">["params"];

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("orders");
  return { title: allowed ? dict.admin.sections.orders : { absolute: dict.admin.title } };
}

/** One order: what was ordered, who for, the tracking number, and the steps staff can take (ADR-048). */
async function Order({ params }: { params: Params }) {
  const [{ id }, locale, dict, access] = await Promise.all([params, getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.orders;
  const saving = dict.admin.changes.saving;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "orders");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  let order: StaffOrder | null;
  let canManage: boolean;
  try {
    [order, canManage] = await Promise.all([getOrders().get(access.context, id), access.context.can(COMMERCE_PERMISSIONS.ordersManage)]);
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="orders">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const back = (
    <Link href={`/${locale}/admin/orders`} prefetch={false} className="inline-flex min-h-11 items-center text-sm text-wine underline-offset-4 hover:underline">
      <span aria-hidden="true" className="me-2 rtl:-scale-x-100">←</span>
      {copy.back}
    </Link>
  );
  if (!order) {
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="orders">
        <AdminState title={copy.missing} body={copy.missingBody} action={back} />
      </AdminFrame>
    );
  }

  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl, { useGrouping: false });
  const when = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
  const price = (minor: number) => formatMoney(money(minor, "IRR"), { locale: intl });
  const { customer, state } = order;
  const hidden = (
    <>
      <input type="hidden" name="id" value={order.id} />
      <input type="hidden" name="version" value={order.version} />
    </>
  );
  const facts: readonly (readonly [string, string, "ltr"?])[] = [
    [copy.customerName, customer.name],
    [copy.phone, customer.phone, "ltr"],
    [copy.city, customer.city],
    [copy.address, customer.address],
    [copy.postalCode, customer.postalCode, "ltr"],
    ...(customer.note ? [[copy.note, customer.note] as const] : []),
  ];
  const cancellable = state === "awaiting_payment" || state === "expired" || state === "payment_review";

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="orders">
      {back}
      <div className="mt-2">
        <PageHeader eyebrow={dict.admin.sections.orders} title={copy.order.replace("{number}", number.format(order.number))} intro={copy.hints[state]} />
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted">
        <StatusBadge className={state === "payment_review" ? "border-wine text-wine" : undefined}>{copy.states[state]}</StatusBadge>
        {when.format(order.createdAt)}
      </p>

      <Panel id="order-payment" title={copy.payment} className="mt-8">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">{copy.total}</dt>
            <dd className="mt-1 text-lg font-medium">{price(order.totalMinor)}</dd>
          </div>
          <div>
            <dt className="text-muted">{copy.reference}</dt>
            <dd className="mt-1 text-lg font-medium break-all">{order.paymentReference ? <bdi dir="ltr">{order.paymentReference}</bdi> : <span className="text-sm font-normal text-muted">{copy.noReference}</span>}</dd>
          </div>
        </dl>
        {canManage ? (
          <div className="mt-5 space-y-3">
            {state === "payment_review" ? (
              <ActionForm action={confirmOrderAction} locale={locale}>
                {hidden}
                <p className="mb-3 max-w-prose text-sm text-muted">{copy.confirmHint}</p>
                <FormButton label={copy.confirm} pendingLabel={saving} />
              </ActionForm>
            ) : null}
            {state === "confirmed" ? (
              <ActionForm action={shipOrderAction} locale={locale}>
                {hidden}
                <FormButton label={copy.ship} pendingLabel={saving} />
              </ActionForm>
            ) : null}
            {cancellable ? (
              // Behind a disclosure, so an order is not cancelled with one stray tap.
              <details className="group">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-wine underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90">›</span>
                  {state === "payment_review" ? copy.reject : copy.cancel}
                </summary>
                <ActionForm action={cancelOrderAction} locale={locale} className="mt-2 rounded-control bg-ivory p-3">
                  {hidden}
                  <p className="mb-3 max-w-prose text-sm">{state === "payment_review" ? copy.rejectHint : copy.cancelHint}</p>
                  <FormButton label={copy.cancelConfirm} pendingLabel={saving} variant="secondary" />
                </ActionForm>
              </details>
            ) : null}
          </div>
        ) : null}
      </Panel>

      <Panel id="order-customer" title={copy.customer} className="mt-6">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
          {facts.map(([label, value, dir]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="break-words">
                {label === copy.phone ? (
                  <a href={`tel:${value}`} className="inline-flex min-h-11 items-center text-wine underline underline-offset-4">
                    <bdi dir="ltr">{value}</bdi>
                  </a>
                ) : (
                  <bdi dir={dir ?? "auto"}>{value}</bdi>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel id="order-items" title={copy.items} className="mt-6">
        <ul className="divide-y divide-champagne-soft">
          {order.lines.map((line) => {
            const options = locale === "fa" ? line.optionsFa : line.optionsEn;
            return (
              <li key={line.sku} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">
                    <bdi>{locale === "fa" ? line.nameFa : line.nameEn}</bdi>
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {options ? <><bdi>{options}</bdi> · </> : null}
                    <bdi dir="ltr">{line.sku}</bdi>
                  </p>
                </div>
                <p>
                  {number.format(line.quantity)} × {price(line.unitMinor)}
                </p>
              </li>
            );
          })}
        </ul>
        <dl className="mt-4 space-y-1 border-t border-champagne-soft pt-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{copy.subtotal}</dt>
            <dd>{price(order.subtotalMinor)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{copy.shipping}</dt>
            <dd>{order.shippingMinor === 0 ? copy.freeShipping : price(order.shippingMinor)}</dd>
          </div>
          <div className="flex justify-between gap-4 font-medium">
            <dt>{copy.total}</dt>
            <dd>{price(order.totalMinor)}</dd>
          </div>
        </dl>
      </Panel>
    </AdminFrame>
  );
}

export default function OrderPage({ params }: PageProps<"/[locale]/admin/orders/[id]">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Order params={params} />
    </Suspense>
  );
}
