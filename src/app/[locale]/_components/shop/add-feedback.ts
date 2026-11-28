import type { Dictionary } from "@/shared/i18n/dictionaries";

type AddCopy = Pick<Dictionary["shop"], "added" | "addedPartly" | "bagLineFull">;

/** The message for an add-to-bag attempt: everything fitted, only part of it, or nothing at all. */
export function addFeedback(
  { added, requested }: { added: number; requested: number },
  copy: AddCopy,
  { limit, format }: { limit: number; format: (n: number) => string },
): string {
  if (added >= requested) return copy.added;
  const template = added > 0 ? copy.addedPartly : copy.bagLineFull;
  return template.replace("{added}", format(added)).replace("{limit}", format(limit));
}
