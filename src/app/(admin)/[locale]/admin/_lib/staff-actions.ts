"use server";

import { getIdentity, type IdentityError } from "@/modules/identity";

import { runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to staff accounts and roles (ADR-046). Each action reads only its form and goes through
 * runChange, which checks the request and the session; the identity service checks the permission.
 * Every export here is a public endpoint, so each one takes only a form.
 */

/** What the identity service reported, as the codes the form's sentences are keyed by. */
function issues(error: IdentityError): { code: string }[] {
  if (error.code === "weak_password") return error.issues.map((issue) => ({ code: `password_${issue}` }));
  return [{ code: error.code }];
}

export async function createStaffAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const name = text(form, "name");
      // Counted as the database counts it, so a forged long name is a sentence and not an error.
      if ([...name].length > 120) return { ok: false as const, issues: [{ code: "text_too_long" }] };
      const result = await getIdentity().users.createUser(ctx, { email: text(form, "email"), password: String(form.get("password") ?? ""), displayName: name || undefined });
      return result.ok ? { ok: true as const } : { ok: false as const, issues: issues(result.error) };
    },
    (dict) => dict.admin.staff.created,
  );
}

export async function setStaffRolesAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const roleKeys = form.getAll("roles").filter((value): value is string => typeof value === "string");
      const result = await getIdentity().users.setRoles(ctx, { userId: text(form, "id"), roleKeys });
      return result.ok ? { ok: true as const } : { ok: false as const, issues: issues(result.error) };
    },
    (dict) => dict.admin.staff.rolesSaved,
  );
}

export async function setStaffStatusAction(form: FormData): Promise<ChangeState> {
  const enable = text(form, "to") === "active";
  return runChange(
    form,
    async (ctx) => {
      const id = text(form, "id");
      // The menu does not offer this; a forged form is refused here too, so nobody locks themselves out.
      if (!enable && ctx.actor.kind === "user" && ctx.actor.userId === id) return { ok: false as const, issues: [{ code: "staff_self" }] };
      const result = await getIdentity().users.setUserStatus(ctx, { userId: id, status: enable ? "active" : "disabled" });
      return result.ok ? { ok: true as const } : { ok: false as const, issues: issues(result.error) };
    },
    (dict) => (enable ? dict.admin.staff.enabled : dict.admin.staff.disabled),
  );
}
