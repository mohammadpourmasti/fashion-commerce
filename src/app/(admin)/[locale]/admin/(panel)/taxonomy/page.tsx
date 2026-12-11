import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { collectionCategoryKey, collections } from "@/app/[locale]/_components/categories";
import { findAxis, getCatalog } from "@/composition/catalog";
import type { AttributeValueView, CategoryView } from "@/modules/catalog";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { Field, PageHeader, Panel, Select, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import type { ChangeState } from "../../_lib/change-state";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";
import {
  addAxisValueAction,
  createBrandAction,
  createCategoryAction,
  moveAxisValueAction,
  moveCategoryAction,
  renameBrandAction,
  renameCategoryAction,
  setAxisValueStatusAction,
  setBrandStatusAction,
  setCategoryStatusAction,
  updateAxisValueAction,
} from "../../_lib/taxonomy-actions";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("taxonomy");
  return { title: allowed ? dict.admin.sections.taxonomy : { absolute: dict.admin.title } };
}

type Action = (form: FormData) => Promise<ChangeState>;
type Named = { readonly translations?: readonly { locale: string; name: string }[]; readonly labels?: readonly { locale: string; name: string }[] };
const nameIn = (item: Named, locale: string) => (item.translations ?? item.labels ?? []).find((t) => t.locale === locale)?.name ?? "";
const shown = (item: Named, locale: Locale) => nameIn(item, locale) || nameIn(item, "fa");

/** Names are at most 120 characters in the catalog; the browser stops longer ones before sending. */
const NAME_MAX = 120;

/** The Persian and English name fields, filled with what is stored. */
function NameFields({ copy, item, faHint, hasPage }: { copy: Dictionary["admin"]["taxonomy"]; item?: Named; faHint?: string; hasPage?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={copy.nameFa} name="nameFa" defaultValue={item ? nameIn(item, "fa") : undefined} required dir="rtl" hint={faHint} maxLength={NAME_MAX} />
      <Field label={copy.nameEn} name="nameEn" defaultValue={item ? nameIn(item, "en") : undefined} dir="ltr" hint={item && hasPage ? copy.nameEnHint : undefined} maxLength={NAME_MAX} />
    </div>
  );
}

/** A one-button form: the button's visible text is short, and its name says which item it acts on. */
function RowButton({ action, locale, fields, label, item, saving, unavailable, className }: { action: Action; locale: Locale; fields: Record<string, string>; label: string; item: string; saving: string; unavailable?: boolean; className?: string }) {
  return (
    <ActionForm action={action} locale={locale} keepFocus className={className}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <FormButton label={label} srLabel={item} pendingLabel={saving} unavailable={unavailable} variant="secondary" className="h-9 px-3 text-xs" />
    </ActionForm>
  );
}

/**
 * One item of a list: its name and state, buttons to move it up or down, archive or restore, and an
 * edit form behind a disclosure. `children` is a nested list (a category's own categories).
 */
function Row({
  locale,
  dict,
  id,
  label,
  status,
  swatch,
  edit,
  statusAction,
  move,
  fields = {},
  children,
}: {
  locale: Locale;
  dict: Dictionary;
  id: string;
  label: string;
  status: "active" | "archived";
  swatch?: string | null;
  edit: ReactNode;
  statusAction: Action;
  move?: { readonly action: Action; readonly first: boolean; readonly last: boolean };
  fields?: Record<string, string>;
  children?: ReactNode;
}) {
  const copy = dict.admin.taxonomy;
  const saving = dict.admin.changes.saving;
  const archived = status === "archived";
  return (
    <li className="border-t border-champagne-soft py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {swatch !== undefined ? (
          <span aria-hidden="true" className={swatch ? "size-5 shrink-0 rounded-full border border-line" : "size-5 shrink-0 rounded-full border border-dashed border-stone"} style={swatch ? { backgroundColor: swatch } : undefined} />
        ) : null}
        <span className={archived ? "text-muted line-through decoration-stone" : "font-medium"}>{label}</span>
        {archived ? <StatusBadge>{copy.archived}</StatusBadge> : null}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {/* Both are always there, so the buttons line up and a row that reaches an end keeps the focused button. */}
          {move ? <RowButton action={move.action} locale={locale} fields={{ ...fields, id, direction: "up" }} label={copy.moveUp} item={label} saving={saving} unavailable={move.first} /> : null}
          {move ? <RowButton action={move.action} locale={locale} fields={{ ...fields, id, direction: "down" }} label={copy.moveDown} item={label} saving={saving} unavailable={move.last} /> : null}
          <RowButton action={statusAction} locale={locale} fields={{ ...fields, id, to: archived ? "active" : "archived" }} label={archived ? copy.restore : copy.archive} item={label} saving={saving} />
        </div>
      </div>
      {archived ? null : (
        <details className="group mt-2">
          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm text-wine underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90">›</span>
            {copy.edit}
            <span className="sr-only">{label}</span>
          </summary>
          <div className="mt-3 rounded-control bg-ivory p-4">{edit}</div>
        </details>
      )}
      {children}
    </li>
  );
}

async function Taxonomy() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.taxonomy;
  const saving = dict.admin.changes.saving;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "taxonomy");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  let data;
  try {
    const catalog = getCatalog();
    const [categories, brands, colors, sizes] = await Promise.all([
      catalog.categories.tree(access.context),
      catalog.brands.list(access.context),
      findAxis(catalog, access.context, "color"),
      findAxis(catalog, access.context, "size"),
    ]);
    const byPosition = <T extends { position: number }>(items: readonly T[]) => [...items].sort((a, b) => a.position - b.position);
    data = { categories, brands, colors: byPosition(colors?.values ?? []), sizes: byPosition(sizes?.values ?? []) };
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="taxonomy">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const takenKeys = new Set(data.categories.map((c) => c.key));
  const childrenOf = (parentId: string | null) => data.categories.filter((c) => c.parentId === parentId).sort((a, b) => a.position - b.position);

  /** The categories under a parent, each with its own categories nested inside it. */
  const categoryList = (parentId: string | null): ReactNode => {
    const items = childrenOf(parentId);
    if (!items.length) return null;
    return (
      <ul className={parentId ? "mt-3 ms-3 border-s-2 border-champagne-soft ps-4 sm:ms-5" : undefined}>
        {items.map((category: CategoryView, index) => (
          <Row
            key={category.id}
            locale={locale}
            dict={dict}
            id={category.id}
            label={shown(category, locale)}
            status={category.status}
            statusAction={setCategoryStatusAction}
            move={{ action: moveCategoryAction, first: index === 0, last: index === items.length - 1 }}
            edit={
              <ActionForm action={renameCategoryAction} locale={locale} className="space-y-3">
                <input type="hidden" name="id" value={category.id} />
                <NameFields copy={copy} item={category} hasPage />
                <FormButton label={copy.save} pendingLabel={saving} />
              </ActionForm>
            }
          >
            {categoryList(category.id)}
          </Row>
        ))}
      </ul>
    );
  };

  /** Active categories as choices for "inside", indented by depth. */
  const parentChoices = (parentId: string | null, depth: number): { value: string; label: string }[] =>
    childrenOf(parentId)
      .filter((c) => c.status === "active")
      .flatMap((c) => [{ value: c.id, label: `${"— ".repeat(depth)}${shown(c, locale)}` }, ...parentChoices(c.id, depth + 1)]);

  const valueList = (kind: "color" | "size", values: readonly AttributeValueView[], empty: string) =>
    values.length ? (
      <ul>
        {values.map((value, index) => (
          <Row
            key={value.id}
            locale={locale}
            dict={dict}
            id={value.id}
            label={shown(value, locale)}
            status={value.status}
            swatch={kind === "color" ? value.swatchHex : undefined}
            statusAction={setAxisValueStatusAction}
            move={{ action: moveAxisValueAction, first: index === 0, last: index === values.length - 1 }}
            fields={{ kind }}
            edit={
              <ActionForm action={updateAxisValueAction} locale={locale} className="space-y-3">
                <input type="hidden" name="id" value={value.id} />
                <input type="hidden" name="kind" value={kind} />
                <NameFields copy={copy} item={value} />
                {kind === "color" ? <Field label={copy.colors.swatch} name="swatch" type="color" defaultValue={value.swatchHex ?? "#6b252d"} /> : null}
                <FormButton label={copy.save} pendingLabel={saving} />
              </ActionForm>
            }
          />
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted">{empty}</p>
    );

  const addForm = (title: string, action: Action, submit: string, fields: ReactNode) => (
    <div className="mt-6 border-t border-champagne-soft pt-5">
      <h3 className="text-sm font-medium text-plum">{title}</h3>
      <ActionForm action={action} locale={locale} resetOnSuccess className="mt-3 space-y-3">
        {fields}
        <FormButton label={submit} pendingLabel={saving} />
      </ActionForm>
    </div>
  );

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="taxonomy">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.taxonomy} intro={copy.intro} />
      <div className="mt-10 grid gap-6 xl:grid-cols-2">
        <Panel id="categories" title={copy.categories.title} intro={copy.categories.intro} className="xl:col-span-2">
          {categoryList(null) ?? <p className="text-sm text-muted">{copy.categories.empty}</p>}
          {addForm(
            copy.categories.add,
            createCategoryAction,
            copy.categories.submit,
            <>
              <NameFields copy={copy} />
              <Select label={copy.categories.parent} name="parentId" options={[{ value: "", label: copy.categories.topLevel }, ...parentChoices(null, 0)]} className="sm:max-w-sm" />
              <Select
                label={copy.categories.collection}
                name="collection"
                options={[{ value: "", label: copy.categories.collectionNone }, ...collections.filter((c) => !takenKeys.has(collectionCategoryKey(c.slug))).map((c) => ({ value: c.slug, label: dict.nav[c.slug] }))]}
                className="sm:max-w-sm"
              />
              <p className="max-w-prose text-xs text-muted">{copy.categories.collectionHint}</p>
            </>,
          )}
        </Panel>

        <Panel id="colors" title={copy.colors.title} intro={copy.colors.intro}>
          {valueList("color", data.colors, copy.colors.empty)}
          {addForm(
            copy.colors.add,
            addAxisValueAction,
            copy.colors.submit,
            <>
              <input type="hidden" name="kind" value="color" />
              <NameFields copy={copy} />
              <Field label={copy.colors.swatch} name="swatch" type="color" defaultValue="#6b252d" />
            </>,
          )}
        </Panel>

        <Panel id="sizes" title={copy.sizes.title} intro={copy.sizes.intro}>
          {valueList("size", data.sizes, copy.sizes.empty)}
          {addForm(
            copy.sizes.add,
            addAxisValueAction,
            copy.sizes.submit,
            <>
              <input type="hidden" name="kind" value="size" />
              <NameFields copy={copy} faHint={copy.sizes.nameHint} />
            </>,
          )}
        </Panel>

        <Panel id="brands" title={copy.brands.title} intro={copy.brands.intro} className="xl:col-span-2">
          {data.brands.length ? (
            <ul>
              {data.brands.map((brand) => (
                <Row
                  key={brand.id}
                  locale={locale}
                  dict={dict}
                  id={brand.id}
                  label={shown(brand, locale)}
                  status={brand.status}
                  statusAction={setBrandStatusAction}
                  edit={
                    <ActionForm action={renameBrandAction} locale={locale} className="space-y-3">
                      <input type="hidden" name="id" value={brand.id} />
                      <NameFields copy={copy} item={brand} hasPage />
                      <FormButton label={copy.save} pendingLabel={saving} />
                    </ActionForm>
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{copy.brands.empty}</p>
          )}
          {addForm(copy.brands.add, createBrandAction, copy.brands.submit, <NameFields copy={copy} />)}
        </Panel>
      </div>
    </AdminFrame>
  );
}

export default function TaxonomyPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Taxonomy />
    </Suspense>
  );
}
