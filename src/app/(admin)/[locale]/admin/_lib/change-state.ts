import type { Dictionary } from "@/shared/i18n/dictionaries";

/**
 * What a form in the panel shows after it was sent. A "use server" file may only export
 * functions, so the shape and the wording live here, where they can be tested.
 */
export type ChangeState =
  | null
  | { readonly ok: true; readonly message: string; /** A page to open next (a product that was just created). */ readonly next?: string }
  | { readonly ok: false; readonly message: string; readonly problems: readonly string[] };

type Copy = Dictionary["admin"]["changes"];

/** A problem a module service reported: catalog, price and stock issues all have this shape. */
export interface Issue {
  readonly code: string;
  readonly path?: string;
}

/** One plain sentence per problem; unknown codes get the general one, never a raw code. */
export function issueMessages(issues: readonly Issue[], copy: Copy): string[] {
  const known = copy.issues as Readonly<Record<string, string>>;
  return [...new Set(issues.map((i) => (Object.hasOwn(known, i.code) ? known[i.code]! : copy.issues.unknown)))];
}

export const failed = (copy: Copy, problems: readonly string[] = []): ChangeState => ({ ok: false, message: copy.failed, problems });
