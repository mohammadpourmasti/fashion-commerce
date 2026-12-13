"use server";

import { getIdentity, type ChangePasswordResult } from "@/modules/identity";

import { runChange } from "./change";
import type { ChangeState } from "./change-state";

/*
 * The signed-in person's own account (ADR-046). The action reads only its form and goes through
 * runChange, which checks the request and the session; it takes no account id, so it can only ever
 * change the password of whoever is signed in.
 */

/** A password as typed: not trimmed, because spaces are part of it. */
const password = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function issues(error: Extract<ChangePasswordResult, { ok: false }>["error"]): { code: string }[] {
  if (error.code === "weak_password") return error.issues.map((issue) => ({ code: `password_${issue}` }));
  if (error.code === "invalid_credentials") return [{ code: "current_password" }];
  if (error.code === "throttled") return [{ code: "password_throttled" }];
  return [{ code: error.code }];
}

export async function changePasswordAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    async (ctx) => {
      const newPassword = password(form, "newPassword");
      // Checked before anything else, so a typing slip is not counted as an attempt.
      if (newPassword !== password(form, "repeatPassword")) return { ok: false as const, issues: [{ code: "password_mismatch" }] };
      const result = await getIdentity().users.changePassword(ctx, { currentPassword: password(form, "currentPassword"), newPassword });
      return result.ok ? { ok: true as const } : { ok: false as const, issues: issues(result.error) };
    },
    (dict) => dict.admin.account.saved,
  );
}
