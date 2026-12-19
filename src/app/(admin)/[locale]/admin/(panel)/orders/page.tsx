import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getOrders } from "@/composition/store";
import { ORDER_STATUSES, type OrderState, type OrderSummary } from "@/modules/commerce";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { cn } from "@/shared/lib/cn";
import { formatMoney, money } from "@/shared/money/money";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { PageHeader, Panel, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("orders");
  return { title: allowed ? dict.admin.sections.orders : { absolute: dict.admin.title } };
}

const FILTERS: readonly OrderState[] = [...ORDER_STATUSES.filter((s) => s !== "awaiting_payment"), "awaiting_payment", "expired"];
const ORDER: readonly OrderState[] = ["payment_review", "confirmed", "awaiting_payment", "shipped", "cancelled", "expired"];

/** The orders, newest first, optionally only those in one state (ADR-048). */
async function Orders({ searchParams }: { searchParams: PageProps<"/[locale]/admin/orders">["searchParams"] }) {
  const [query, locale, dict, access] = await Promise.all([searchParams, getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.orders;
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

  const state = FILTERS.find((s) => s === query.state);
  let orders: OrderSummary[];
  try {
    orders = await getOrders().list(access.context, state);
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="orders">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl, { useGrouping: false });
  const when = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
  const tab = (value: OrderState | undefined, label: string) => (
    <li key={value ?? "all"}>
      <Link
        href={`/${locale}/admin/orders${value ? `?state=${value}` : ""}`}
        prefetch={false}
        aria-current={value === state ? "page" : undefined}
        className={cn("inline-flex min-h-11 items-center rounded-control border px-4 text-sm", value === state ? "border-wine bg-wine text-ivory" : "border-line bg-white hover:border-wine")}
      >
        {label}
      </Link>
    </li>
  );

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="orders">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.orders} intro={copy.intro} />
      <nav aria-label={copy.filter} className="mt-8">
        <ul className="flex flex-wrap gap-2">
          {tab(undefined, copy.all)}
          {ORDER.map((s) => tab(s, copy.states[s]))}
        </ul>
      </nav>
      <Panel id="order-list" title={state ? copy.states[state] : copy.list} className="mt-6">
        {orders.length === 0 ? (
          <p className="text-sm text-muted">{state ? copy.emptyState : copy.empty}</p>
        ) : (
          <ul className="divide-y divide-champagne-soft">
            {orders.map((order) => (
              <li key={order.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium">
                    <Link href={`/${locale}/admin/orders/${order.id}`} prefetch={false} className="text-wine underline-offset-4 after:absolute after:inset-0 hover:underline">
                      {copy.order.replace("{number}", number.format(order.number))}
                    </Link>
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    <bdi>{order.customerName}</bdi> · <bdi>{formatMoney(money(order.totalMinor, "IRR"), { locale: intl })}</bdi> · {when.format(order.createdAt)}
                  </p>
                </div>
                <StatusBadge className={order.state === "payment_review" ? "border-wine text-wine" : undefined}>{copy.states[order.state]}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </AdminFrame>
  );
}

export default function OrdersPage({ searchParams }: PageProps<"/[locale]/admin/orders">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}
