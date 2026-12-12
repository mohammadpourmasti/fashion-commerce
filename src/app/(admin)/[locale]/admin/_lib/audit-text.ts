import type { AuditView } from "@/modules/identity";
import type { Dictionary } from "@/shared/i18n/dictionaries";

/** Wraps a value so a name or an email keeps its own direction inside a sentence of the other direction. */
const isolate = (value: string) => `⁨${value}⁩`;

/** One plain sentence for an entry of the log, in the page's language. Unknown kinds are named, never hidden. */
export function describeAudit(entry: AuditView, dict: Dictionary): string {
  const copy = dict.admin.audit;
  const templates = copy.types as Readonly<Record<string, string>>;
  const roles = dict.admin.staff.roleNames as Readonly<Record<string, { name: string }>>;

  const person = (label: string | null) => isolate(label ?? copy.removedAccount);
  const actor = entry.actor.type === "user" ? person(entry.actor.label) : entry.actor.type === "system" ? copy.system : copy.someone;
  const subject = entry.subject ? (entry.subject.type === "user" ? person(entry.subject.label) : isolate(entry.subject.id)) : "";
  const roleKey = typeof entry.metadata.role === "string" ? entry.metadata.role : "";
  const role = roleKey ? isolate(Object.hasOwn(roles, roleKey) ? roles[roleKey]!.name : roleKey) : copy.unknownRole;
  const permission = typeof entry.metadata.permission === "string" ? isolate(entry.metadata.permission) : "";

  // A kind may word one outcome differently ("auth.login.success"): a sign-in that worked is not an attempt.
  const key = [`${entry.type}.${entry.outcome}`, entry.type].find((name) => Object.hasOwn(templates, name));
  const template = key ? templates[key]! : copy.otherType;
  const values: Record<string, string> = { actor, subject, role, permission, type: isolate(entry.type) };
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}
