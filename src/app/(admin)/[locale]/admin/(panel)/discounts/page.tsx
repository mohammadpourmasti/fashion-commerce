import type { Metadata } from "next";
import { Suspense } from "react";
import { getCatalog } from "@/composition/catalog";
import { getDiscounts } from "@/composition/store";
import { CATALOG_PERMISSIONS, type CategoryView } from "@/modules/catalog";
import { COMMERCE_PERMISSIONS, discountState, formatStoreDay, type Discount, type DiscountState } from "@/modules/commerce";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { Field, PageHeader, Panel, Select, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { createDiscountAction, setDiscountStatusAction, updateDiscountAction } from "../../_lib/discount-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("discounts");
  return { title: allowed ? dict.admin.sections.discounts : { absolute: dict.admin.title } };
}

type Choice = { value: string; label: string };
type Named = { readonly translations?: readonly { locale: string; name: string }[]; readonly names?: readonly { locale: string; name: string }[] };
const nameOf = (item: Named, locale: Locale) => {
  const list = item.translations ?? item.names ?? [];
  return list.find((t) => t.locale === locale)?.name || list.find((t) => t.locale === "fa")?.name || "";
};

function categoryChoices(categories: readonly CategoryView[], locale: Locale, parentId: string | null = null, depth = 0): { id: string; label: string }[] {
  return categories
    .filter((c) => c.parentId === parentId && c.status === "active")
    .sort((a, b) => a.position - b.position)
    .flatMap((c) => [{ id: c.id, label: `${"— ".repeat(depth)}${nameOf(c, locale)}` }, ...categoryChoices(categories, locale, c.id, depth + 1)]);
}

/** The fields of a discount, for adding one and for changing one. */
function Fields({ discount, dict, locale, targets }: { discount?: Discount; dict: Dictionary; locale: Locale; targets: readonly Choice[] }) {
  const copy = dict.admin.discounts;
  const calendar = locale === "fa" ? "persian" : "gregorian";
  const target = !discount || discount.scope === "all" ? "all" : `${discount.scope}:${discount.targetId}`;
  // A target that is no longer offered (archived, say) stays selectable, so saving does not move the discount.
  const options = targets.some((t) => t.value === target) ? targets : [...targets, { value: target, label: copy.otherTarget }];
  const value = !discount ? "" : String(discount.kind === "percent" ? discount.value : Math.round(discount.value / 10));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={copy.name} name="name" defaultValue={discount?.name} required dir="auto" maxLength={120} hint={copy.nameHint} />
      <Field label={copy.code} name="code" defaultValue={discount?.code ?? ""} dir="ltr" maxLength={24} hint={copy.codeHint} />
      <Select label={copy.kind} name="kind" defaultValue={discount?.kind ?? "percent"} options={[{ value: "percent", label: copy.percent }, { value: "amount", label: copy.amount }]} />
      <Field label={copy.value} name="value" defaultValue={value} required dir="ltr" inputMode="numeric" maxLength={20} hint={copy.valueHint} />
      <Select label={copy.target} name="target" defaultValue={target} options={options} className="sm:col-span-2" />
      <Field label={copy.startsOn} name="startsOn" defaultValue={discount?.startsAt ? formatStoreDay(discount.startsAt, calendar) : ""} dir="ltr" maxLength={20} hint={copy.dateHint} />
      {/* The stored end is the start of the following day; the field shows the last day included. */}
      <Field label={copy.endsOn} name="endsOn" defaultValue={discount?.endsAt ? formatStoreDay(new Date(discount.endsAt.getTime() - 1), calendar) : ""} dir="ltr" maxLength={20} hint={copy.endsHint} />
    </div>
  );
}

async function Discounts() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.discounts;
  const saving = dict.admin.changes.saving;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "discounts");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  let data: { discounts: Discount[]; targets: Choice[]; canManage: boolean };
  try {
    const ctx = access.context;
    const [discounts, canManage, canSeeCatalog] = await Promise.all([getDiscounts().list(ctx), ctx.can(COMMERCE_PERMISSIONS.discountsManage), ctx.can(CATALOG_PERMISSIONS.productsRead)]);
    // Without the catalog's read permission only "everything" can be chosen or named.
    const catalog = getCatalog();
    const [categories, products] = canSeeCatalog ? await Promise.all([catalog.categories.tree(ctx), catalog.products.list(ctx, {})]) : [[], []];
    data = {
      discounts,
      canManage,
      targets: [
        { value: "all", label: copy.everything },
        ...categoryChoices(categories, locale).map((c) => ({ value: `category:${c.id}`, label: `${copy.categoryPrefix}: ${c.label}` })),
        ...products.filter((p) => p.status !== "archived").map((p) => ({ value: `product:${p.id}`, label: `${copy.productPrefix}: ${nameOf(p, locale)}` })),
      ],
    };
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="discounts">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  const day = new Intl.DateTimeFormat(localeMeta[locale].intl, { dateStyle: "medium", timeZone: "Asia/Tehran" });
  const now = new Date();
  const targetName = new Map(data.targets.map((t) => [t.value, t.label.replace(/^(— )+/, "")]));
  const summary = (d: Discount) =>
    [
      d.kind === "percent" ? copy.percentOff.replace("{value}", number.format(d.value)) : copy.amountOff.replace("{value}", number.format(Math.round(d.value / 10))),
      targetName.get(d.scope === "all" ? "all" : `${d.scope}:${d.targetId}`) ?? copy.otherTarget,
      d.startsAt ? copy.from.replace("{date}", day.format(d.startsAt)) : null,
      d.endsAt ? copy.until.replace("{date}", day.format(new Date(d.endsAt.getTime() - 1))) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const badge: Record<DiscountState, string | undefined> = { running: "border-wine text-wine", scheduled: undefined, paused: undefined, ended: "text-muted" };

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="discounts">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.discounts} intro={copy.intro} />
      {data.canManage ? (
        <a href="#discount-add" className="mt-6 inline-flex min-h-11 items-center rounded-control bg-wine px-5 text-sm font-medium text-ivory hover:bg-wine-deep">
          {copy.add}
        </a>
      ) : null}

      <Panel id="discount-list" title={copy.list} className="mt-10">
        {data.discounts.length === 0 ? (
          <p className="text-sm text-muted">{copy.empty}</p>
        ) : (
          <ul className="divide-y divide-champagne-soft">
            {data.discounts.map((d) => {
              const state = discountState(d, now);
              return (
                <li key={d.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-medium">
                        <bdi>{d.name}</bdi>
                      </h3>
                      <p className="mt-0.5 text-xs text-muted">{summary(d)}</p>
                      {d.code ? (
                        <p className="mt-0.5 text-xs text-muted">
                          {copy.code}: <bdi dir="ltr">{d.code}</bdi> · {copy.codeLater}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge className={badge[state]}>{copy.states[state]}</StatusBadge>
                  </div>
                  {data.canManage ? (
                    <div className="mt-2">
                      {state !== "ended" ? (
                        <ActionForm action={setDiscountStatusAction} locale={locale} keepFocus>
                          <input type="hidden" name="id" value={d.id} />
                          <input type="hidden" name="to" value={d.status === "paused" ? "active" : "paused"} />
                          <FormButton label={d.status === "paused" ? copy.resume : copy.pause} srLabel={d.name} pendingLabel={saving} variant="secondary" className="h-11 px-4 text-xs sm:h-9" />
                        </ActionForm>
                      ) : null}
                      <details className="group mt-2">
                        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-wine underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                          <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90">›</span>
                          {copy.edit}
                          <span className="sr-only"> {d.name}</span>
                        </summary>
                        <ActionForm action={updateDiscountAction} locale={locale} className="mt-3 space-y-3 rounded-control bg-ivory p-3">
                          <input type="hidden" name="id" value={d.id} />
                          <input type="hidden" name="version" value={d.version} />
                          <Fields discount={d} dict={dict} locale={locale} targets={data.targets} />
                          <FormButton label={copy.save} pendingLabel={saving} />
                        </ActionForm>
                      </details>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {data.canManage ? (
        <Panel id="discount-add" title={copy.add} intro={copy.addIntro} className="mt-6">
          <ActionForm action={createDiscountAction} locale={locale} resetOnSuccess className="space-y-3">
            <Fields dict={dict} locale={locale} targets={data.targets} />
            <FormButton label={copy.create} pendingLabel={saving} />
          </ActionForm>
        </Panel>
      ) : null}
    </AdminFrame>
  );
}

export default function DiscountsPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Discounts />
    </Suspense>
  );
}
