"use server";

import { getDiscounts } from "@/composition/store";
import { dayAfter, normalizeCode, parsePercent, parseStoreDay, parseToman, type DiscountInput } from "@/modules/commerce";

import { runChange, text } from "./change";
import type { ChangeState } from "./change-state";

/*
 * Changes to discounts (ADR-044). Each action reads only its form and goes through runChange, which
 * checks the request and the session; the discount service checks the permission and validates.
 * Every export here is a public endpoint, so each one takes only a form.
 */

/** The form as a discount. `undefined` marks something typed that could not be read. */
function read(form: FormData): DiscountInput {
  const kind = text(form, "kind");
  const raw = text(form, "value");
  // "applies to" is one choice: "all", "category:<id>" or "product:<id>".
  const [scope = "", targetId] = text(form, "target").split(":");
  const lastDay = parseStoreDay(text(form, "endsOn"));
  return {
    name: text(form, "name"),
    code: normalizeCode(text(form, "code")),
    kind,
    value: kind === "percent" ? parsePercent(raw) : parseToman(raw),
    scope,
    targetId: targetId ?? null,
    startsAt: parseStoreDay(text(form, "startsOn")),
    // The last day is included, so the discount ends when the next one starts.
    endsAt: lastDay ? dayAfter(lastDay) : lastDay,
  };
}

export async function createDiscountAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getDiscounts().create(ctx, read(form)),
    (dict) => dict.admin.discounts.added,
  );
}

export async function updateDiscountAction(form: FormData): Promise<ChangeState> {
  return runChange(
    form,
    (ctx) => getDiscounts().update(ctx, { ...read(form), id: text(form, "id"), version: Number.parseInt(text(form, "version"), 10) }),
    (dict) => dict.admin.discounts.saved,
  );
}

export async function setDiscountStatusAction(form: FormData): Promise<ChangeState> {
  const resume = text(form, "to") === "active";
  return runChange(
    form,
    (ctx) => getDiscounts().setStatus(ctx, { id: text(form, "id"), status: resume ? "active" : "paused" }),
    (dict) => (resume ? dict.admin.discounts.resumed : dict.admin.discounts.paused),
  );
}
