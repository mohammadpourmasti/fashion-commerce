import { describe, expect, it } from "vitest";

import { dictionaries } from "@/shared/i18n/dictionaries";
import { addFeedback } from "./add-feedback";

const options = (intl: string) => ({ limit: 10, format: (n: number) => new Intl.NumberFormat(intl).format(n) });

describe.each([
  ["fa", "fa-IR", "۲", "۱۰"],
  ["en", "en-US", "2", "10"],
] as const)("add-to-bag message (%s)", (locale, intl, two, ten) => {
  const copy = dictionaries[locale].shop;
  const say = (added: number, requested: number) => addFeedback({ added, requested }, copy, options(intl));

  it("keeps the usual success message when everything was added", () => {
    expect(say(1, 1)).toBe(copy.added);
    expect(say(5, 5)).toBe(copy.added);
  });

  it("says how many were added when only part of the request fitted", () => {
    const message = say(2, 5);
    expect(message).not.toBe(copy.added);
    expect(message).toContain(two);
    expect(message).toContain(ten);
    expect(message).not.toMatch(/[{}]/);
  });

  it("does not claim success when the line is already full", () => {
    const message = say(0, 1);
    expect(message).not.toBe(copy.added);
    expect(message).not.toBe(say(2, 5));
    expect(message).toContain(ten);
    expect(message).not.toMatch(/[{}]/);
  });
});
