import type { AuditView } from "@/modules/identity";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { formatMoney, money } from "@/shared/money/money";

/** Wraps a value so a name or an email keeps its own direction inside a sentence of the other direction. */
const isolate = (value: string) => `⁨${value}⁩`;

/** One plain sentence for an entry of the log, in the page's language. Unknown kinds are named, never hidden. */
export function describeAudit(entry: AuditView, dict: Dictionary, locale: Locale): string {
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
  const values: Record<string, string> = { actor, subject, role, permission, type: isolate(entry.type), ...shopValues(entry, dict, locale) };
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

/** The words for changes in the shop: what was changed, as it was called then, and the figures. */
function shopValues(entry: AuditView, dict: Dictionary, locale: Locale): Record<string, string> {
  const copy = dict.admin.audit;
  const intl = localeMeta[locale].intl;
  const { metadata } = entry;
  const word = (key: string) => (typeof metadata[key] === "string" ? (metadata[key] as string) : "");
  const number = (key: string) => (typeof metadata[key] === "number" ? (metadata[key] as number) : null);
  const count = (key: string) => {
    const value = number(key);
    return value === null ? "—" : new Intl.NumberFormat(intl).format(value);
  };
  const price = (key: string) => {
    const value = number(key);
    return value === null || !Number.isSafeInteger(value) ? "—" : isolate(formatMoney(money(value, "IRR"), { locale: intl }));
  };

  const name = locale === "fa" ? word("nameFa") : word("nameEn") || word("nameFa");
  const sku = word("sku");
  // A combination is named by its product and its code; either may be all there is.
  const item = [name ? isolate(name) : "", sku ? isolate(sku) : ""].filter(Boolean).join(" — ") || copy.unnamedProduct;

  const value = number("value");
  const amount =
    value === null || !Number.isSafeInteger(value)
      ? "—"
      : word("kind") === "percent"
        ? isolate(new Intl.NumberFormat(intl, { style: "percent" }).format(value / 100))
        : isolate(formatMoney(money(value, "IRR"), { locale: intl }));

  // What happened to the price before discount, when anything did: it is what shoppers see crossed out.
  const [was, now] = [number("previousCompareAtMinor"), number("compareAtMinor")];
  const compareSentence = was === now ? "" : was === null ? copy.compareAdded : now === null ? copy.compareRemoved : copy.compareChanged;
  const compareNote = compareSentence.replace("{old}", price("previousCompareAtMinor")).replace("{new}", price("compareAtMinor"));

  return {
    item,
    name: isolate(word("name") || "—"),
    amount,
    count: count("count"),
    before: count("before"),
    after: count("after"),
    price: price("amountMinor"),
    previous: price("previousAmountMinor"),
    compareNote,
    number: number("number") === null ? "—" : new Intl.NumberFormat(intl, { useGrouping: false }).format(number("number")!),
    card: isolate(word("card") || "—"),
  };
}
