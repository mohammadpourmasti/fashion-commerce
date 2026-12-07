import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { demoProducts } from "@/modules/commerce";
import { locales } from "@/shared/i18n/config";
import en from "@/shared/i18n/dictionaries/en";
import fa from "@/shared/i18n/dictionaries/fa";
import { SampleProducts } from "./sample-products";

const dictionaries = { en, fa };
const render = (locale: (typeof locales)[number]) => renderToString(createElement(SampleProducts, { locale, dict: dictionaries[locale] }));
/** React escapes apostrophes in text. */
const escaped = (text: string) => text.replaceAll("'", "&#x27;");

describe("sample products in the Command Center", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["production", ""],
    ["production", "production"],
    ["production", "staging"],
    ["development", "staging"],
  ])("renders nothing with NODE_ENV=%s and APP_ENV=%s", (nodeEnv, appEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("APP_ENV", appEnv || undefined);
    for (const locale of locales) expect(render(locale)).toBe("");
  });

  it("keeps each size whole, so a line can only break between sizes", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ENV", undefined);
    const html = render("en");
    expect(html).toContain('<span class="whitespace-nowrap">10-11</span>');
    expect(html).toContain('<span class="whitespace-nowrap">2-3 ·</span>');
  });

  it.each([
    ["development", ""],
    ["production", "preview"],
  ])("lists every sample product, labelled as a sample, with NODE_ENV=%s and APP_ENV=%s", (nodeEnv, appEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("APP_ENV", appEnv || undefined);
    for (const locale of locales) {
      const html = render(locale);
      const copy = dictionaries[locale].admin.samples;
      expect(html).toContain(copy.badge);
      expect(html).toContain(escaped(copy.note));
      for (const product of demoProducts) expect(html).toContain(escaped(product.name[locale]));
      // Read-only: nothing to press or fill in.
      expect(html).not.toMatch(/<(a|button|input|form|select)\b/);
    }
  });
});
