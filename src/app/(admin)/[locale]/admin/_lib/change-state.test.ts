import { describe, expect, it } from "vitest";

import en from "@/shared/i18n/dictionaries/en";
import fa from "@/shared/i18n/dictionaries/fa";

import { issueMessages } from "./change-state";

const issue = (code: string) => ({ code, path: "x" }) as Parameters<typeof issueMessages>[0][number];

describe("problems shown after a change", () => {
  it("gives each known problem its own sentence, once", () => {
    expect(issueMessages([issue("slug_taken"), issue("invalid_name"), issue("slug_taken")], en.admin.changes)).toEqual([
      en.admin.changes.issues.slug_taken,
      en.admin.changes.issues.invalid_name,
    ]);
  });

  it("never shows a raw code: unknown ones, and names that every object has, get the general sentence", () => {
    for (const code of ["no_such_code", "__proto__", "toString", "constructor"]) {
      expect(issueMessages([issue(code)], fa.admin.changes)).toEqual([fa.admin.changes.issues.unknown]);
    }
  });

  it("has a Persian sentence for every English one", () => {
    expect(Object.keys(fa.admin.changes.issues).sort()).toEqual(Object.keys(en.admin.changes.issues).sort());
  });
});
