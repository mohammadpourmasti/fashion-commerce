import type { CatalogIssue } from "@/modules/catalog";
import type { Dictionary } from "@/shared/i18n/dictionaries";

/**
 * What a form in the panel shows after it was sent. A "use server" file may only export
 * functions, so the shape and the wording live here, where they can be tested.
 */
export type ChangeState =
  | null
  | { readonly ok: true; readonly message: string }
  | { readonly ok: false; readonly message: string; readonly problems: readonly string[] };

type Copy = Dictionary["admin"]["changes"];

/** One plain sentence per problem; unknown codes get the general one, never a raw code. */
export function issueMessages(issues: readonly CatalogIssue[], copy: Copy): string[] {
  const known = copy.issues as Readonly<Record<string, string>>;
  return [...new Set(issues.map((i) => (Object.hasOwn(known, i.code) ? known[i.code]! : copy.issues.unknown)))];
}

export const failed = (copy: Copy, problems: readonly string[] = []): ChangeState => ({ ok: false, message: copy.failed, problems });
