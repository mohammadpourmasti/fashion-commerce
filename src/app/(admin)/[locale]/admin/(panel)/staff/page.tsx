import type { Metadata } from "next";
import { Suspense } from "react";
import { getIdentity, IDENTITY_PERMISSIONS, OWNER_ROLE, PASSWORD_MIN_LENGTH, type RoleView, type StaffMember } from "@/modules/identity";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ActionForm, FormButton } from "../../_components/action-form";
import { AdminFrame } from "../../_components/admin-frame";
import { AdminLoading } from "../../_components/admin-loading";
import { AdminState } from "../../_components/admin-state";
import { CheckboxGroup, Field, PageHeader, Panel, StatusBadge } from "../../_components/admin-ui";
import { AdminUnavailable } from "../../_components/admin-unavailable";
import { createStaffAction, setStaffRolesAction, setStaffStatusAction } from "../../_lib/staff-actions";
import { authorizeSection, loadAccess, logUnavailable, requireStaff } from "../../_lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const [dict, loaded] = await Promise.all([getDictionary(), loadAccess()]);
  const allowed = loaded.status === "staff" && loaded.access.sections.includes("staff");
  return { title: allowed ? dict.admin.sections.staff : { absolute: dict.admin.title } };
}

async function Staff() {
  const [locale, dict, access] = await Promise.all([getLocale(), getDictionary(), requireStaff()]);
  const copy = dict.admin.staff;
  const saving = dict.admin.changes.saving;
  if (!access) {
    return (
      <AdminFrame locale={locale} dict={dict}>
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }
  const result = await authorizeSection(access, "staff");
  if (result.status !== "allowed") {
    return (
      <AdminFrame locale={locale} dict={dict} access={access}>
        {result.status === "unavailable" ? <AdminUnavailable dict={dict} /> : <AdminState title={dict.admin.denied.title} body={dict.admin.denied.body} />}
      </AdminFrame>
    );
  }

  let data: { members: StaffMember[]; roles: RoleView[]; canManageUsers: boolean; canManageRoles: boolean };
  try {
    const ctx = access.context;
    const users = getIdentity().users;
    const [members, roles, canManageUsers, canManageRoles] = await Promise.all([
      users.list(ctx),
      users.roles(ctx),
      ctx.can(IDENTITY_PERMISSIONS.usersManage),
      ctx.can(IDENTITY_PERMISSIONS.rolesManage),
    ]);
    data = { members, roles, canManageUsers, canManageRoles };
  } catch (error) {
    logUnavailable(error);
    return (
      <AdminFrame locale={locale} dict={dict} access={access} current="staff">
        <AdminUnavailable dict={dict} />
      </AdminFrame>
    );
  }

  const selfId = access.context.actor.kind === "user" ? access.context.actor.userId : null;
  const names = copy.roleNames as Readonly<Record<string, { name: string; hint: string }>>;
  const roleName = (role: { key: string; name: string }) => (Object.hasOwn(names, role.key) ? names[role.key]!.name : role.name);
  // Owner first, then in the order the screen's texts list them; a role without a text comes last.
  const order = Object.keys(names);
  const rank = (key: string) => (order.indexOf(key) + 1 || order.length + 1);
  const roles = [...data.roles].sort((a, b) => rank(a.key) - rank(b.key));
  const nameByKey = new Map(roles.map((r) => [r.key, roleName(r)]));
  const day = new Intl.DateTimeFormat(localeMeta[locale].intl, { dateStyle: "medium", timeZone: "Asia/Tehran" });

  return (
    <AdminFrame locale={locale} dict={dict} access={access} current="staff">
      <PageHeader eyebrow={dict.admin.title} title={dict.admin.sections.staff} intro={copy.intro} />
      {data.canManageUsers ? (
        <a href="#staff-add" className="mt-6 inline-flex min-h-11 items-center rounded-control bg-wine px-5 text-sm font-medium text-ivory hover:bg-wine-deep">
          {copy.add}
        </a>
      ) : null}

      <Panel id="staff-list" title={copy.list} intro={data.canManageRoles ? undefined : copy.onlyOwnerNote} className="mt-10">
        <ul className="divide-y divide-champagne-soft">
          {data.members.map((member) => {
            const mine = member.id === selfId;
            const held = member.roleKeys.map((key) => nameByKey.get(key) ?? key);
            const label = member.displayName ?? member.email;
            return (
              <li key={member.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-medium break-words">
                      <bdi>{label}</bdi>
                    </h3>
                    {member.displayName ? (
                      <p className="mt-0.5 text-xs break-words text-muted">
                        <bdi dir="ltr">{member.email}</bdi>
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-muted">{copy.since.replace("{date}", day.format(member.createdAt))}</p>
                    <p className="mt-1 text-sm">{held.length > 0 ? <><span className="text-muted">{copy.rolesLabel}: </span>{held.join(locale === "fa" ? "، " : ", ")}</> : <span className="text-muted">{copy.noRoles}</span>}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {mine ? <StatusBadge>{copy.you}</StatusBadge> : null}
                    <StatusBadge className={member.status === "active" ? "border-wine text-wine" : "text-muted"}>{copy.states[member.status]}</StatusBadge>
                  </div>
                </div>

                {/* An owner's account is disabled or enabled only by someone who manages roles. */}
                {data.canManageUsers && !mine && (data.canManageRoles || !member.roleKeys.includes(OWNER_ROLE)) ? (
                  <div className="mt-2">
                    <ActionForm action={setStaffStatusAction} locale={locale} keepFocus>
                      <input type="hidden" name="id" value={member.id} />
                      <input type="hidden" name="to" value={member.status === "active" ? "disabled" : "active"} />
                      <FormButton label={member.status === "active" ? copy.disable : copy.enable} srLabel={label} pendingLabel={saving} variant="secondary" className="h-11 px-4 text-xs sm:h-9" />
                    </ActionForm>
                  </div>
                ) : null}

                {data.canManageRoles ? (
                  <details className="group mt-2">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-wine [&::-webkit-details-marker]:hidden">
                      <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90">›</span>
                      {/* Underlining the words alone keeps the line off the turning arrow. */}
                      <span className="underline-offset-4 group-hover:underline">{copy.changeRoles}</span>
                      <span className="sr-only"> {label}</span>
                    </summary>
                    <ActionForm action={setStaffRolesAction} locale={locale} className="mt-3 space-y-3 rounded-control bg-ivory p-3">
                      <input type="hidden" name="id" value={member.id} />
                      <CheckboxGroup
                        legend={copy.rolesLabel}
                        name="roles"
                        options={roles.map((role) => ({ value: role.key, label: roleName(role), checked: member.roleKeys.includes(role.key) }))}
                      />
                      <FormButton label={copy.saveRoles} pendingLabel={saving} />
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel id="staff-roles" title={copy.rolesLabel} className="mt-6">
        <dl className="space-y-3 text-sm">
          {roles.map((role) => (
            <div key={role.key}>
              <dt className="font-medium">{roleName(role)}</dt>
              <dd className="text-muted">{Object.hasOwn(names, role.key) ? names[role.key]!.hint : role.description}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {data.canManageUsers ? (
        <Panel id="staff-add" title={copy.add} intro={copy.addIntro} className="mt-6">
          <ActionForm action={createStaffAction} locale={locale} resetOnSuccess className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={copy.email} name="email" type="email" required dir="ltr" maxLength={254} autoComplete="off" />
              <Field label={copy.name} name="name" dir="auto" maxLength={120} hint={copy.nameHint} autoComplete="off" />
              <Field label={copy.password} name="password" type="password" required dir="ltr" maxLength={128} autoComplete="new-password" hint={copy.passwordHint.replace("{count}", new Intl.NumberFormat(localeMeta[locale].intl).format(PASSWORD_MIN_LENGTH))} className="sm:col-span-2" />
            </div>
            <FormButton label={copy.create} pendingLabel={saving} />
          </ActionForm>
        </Panel>
      ) : null}
    </AdminFrame>
  );
}

export default function StaffPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Staff />
    </Suspense>
  );
}
