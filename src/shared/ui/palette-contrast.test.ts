import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The brand palette lives in `src/app/globals.css`. This test reads the real tokens and checks
 * the WCAG 2.2 contrast of every pairing the design uses, so a palette edit cannot silently
 * break accessibility (ADR-032).
 */

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

function token(name: string): string {
  const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match?.[1]) throw new Error(`token --color-${name} not found in globals.css`);
  return match[1].toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe("brand palette (ADR-032)", () => {
  it("uses the approved brand colours", () => {
    expect(token("burgundy")).toBe("#4a1f2d");
    expect(token("champagne")).toBe("#b69a70");
    expect(token("ivory")).toBe("#f2ede5");
    expect(token("charcoal")).toBe("#24151b");
  });

  // [foreground, background, minimum ratio, use]
  const pairs: readonly [string, string, number, string][] = [
    ["charcoal", "ivory", 7, "body text"],
    ["charcoal", "ivory-deep", 7, "body text on panels"],
    ["charcoal", "white", 7, "body text on cards"],
    ["charcoal", "champagne-soft", 7, "selected text"],
    ["burgundy", "ivory", 7, "headings and links"],
    ["burgundy", "ivory-deep", 7, "headings on panels"],
    ["ivory", "burgundy", 7, "text on burgundy sections"],
    ["ivory", "burgundy-soft", 7, "text on burgundy hover"],
    ["ivory", "charcoal", 7, "text on dark sections"],
    ["ivory", "charcoal-soft", 7, "text on dark hover"],
    ["champagne", "burgundy", 4.5, "accent text on burgundy"],
    ["champagne", "charcoal", 4.5, "accent text on dark"],
    ["stone-ink", "ivory", 4.5, "small secondary text"],
    ["stone-ink", "ivory-deep", 4.5, "small secondary text on panels"],
    ["stone-ink", "white", 4.5, "small secondary text on cards"],
    ["danger", "ivory", 4.5, "error text"],
    ["stone", "ivory", 3, "large text, icons and indices"],
    ["stone", "white", 3, "large text, icons and indices on cards"],
  ];

  it.each(pairs)("%s on %s is at least %s:1 (%s)", (foreground, background, minimum) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(minimum);
  });

  it("keeps champagne decorative on light grounds (below the text threshold)", () => {
    expect(contrast(token("champagne"), token("ivory"))).toBeLessThan(3);
  });

  it("matches the measurements documented in globals.css", () => {
    expect(contrast(token("charcoal"), token("ivory"))).toBeCloseTo(15.0, 0);
    expect(contrast(token("ivory"), token("burgundy"))).toBeCloseTo(11.8, 0);
    expect(contrast(token("champagne"), token("burgundy"))).toBeCloseTo(5.1, 0);
  });
});
