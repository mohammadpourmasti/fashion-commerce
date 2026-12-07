import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The brand palette lives in `src/app/globals.css`. This test reads the real tokens and checks
 * the WCAG 2.2 contrast of every pairing the design uses, so a palette edit cannot silently
 * break accessibility (ADR-033).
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

/** Hue in degrees (0-360) and saturation (0-1) of a hex colour. */
function hueSaturation(hex: string): { hue: number; saturation: number } {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) return { hue: 0, saturation: 0 };
  const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  const lightness = (max + min) / 2;
  return { hue: (hue * 60 + 360) % 360, saturation: delta / (1 - Math.abs(2 * lightness - 1)) };
}

describe("brand palette (ADR-033)", () => {
  it("uses the approved brand colours", () => {
    expect(token("ivory")).toBe("#f4eee5");
    expect(token("sand")).toBe("#e8dccb");
    expect(token("wine")).toBe("#6b252d");
    expect(token("champagne")).toBe("#b69a70");
    expect(token("espresso")).toBe("#302321");
    expect(token("plum")).toBe("#75445f");
  });

  it("keeps Royal Plum as the only purple-family colour, and a muted one", () => {
    // Purple sits between blue-violet and magenta (about 250 to 320 degrees). Only plum and its hover
    // shade may; saturation stays low so it reads as a deep plum, never as a bright purple.
    for (const name of ["ivory", "sand", "wine", "wine-deep", "champagne", "champagne-soft", "espresso", "espresso-soft", "stone", "stone-ink", "line", "danger"]) {
      const { hue, saturation } = hueSaturation(token(name));
      expect(hue < 250 || hue > 320 || saturation < 0.05, `${name} (hue ${Math.round(hue)}) must not be purple`).toBe(true);
    }
    for (const name of ["plum", "plum-deep"]) {
      expect(hueSaturation(token(name)).saturation, `${name} must stay muted`).toBeLessThan(0.3);
    }
  });

  // [foreground, background, minimum ratio, use]
  const pairs: readonly [string, string, number, string][] = [
    ["espresso", "ivory", 7, "body text"],
    ["espresso", "sand", 7, "body text on panels"],
    ["espresso", "white", 7, "body text on cards"],
    ["espresso", "champagne-soft", 7, "text on soft panels"],
    ["wine", "ivory", 7, "headings and links"],
    ["wine", "sand", 7, "headings on panels"],
    ["wine", "white", 7, "headings on cards"],
    ["wine", "champagne-soft", 7, "headings on soft panels"],
    ["ivory", "wine", 7, "button text"],
    ["ivory", "wine-deep", 7, "button text on hover"],
    ["plum", "ivory", 4.5, "eyebrows and small headings"],
    ["plum", "sand", 4.5, "eyebrows on panels"],
    ["ivory", "plum", 4.5, "text on plum surfaces"],
    ["ivory", "plum-deep", 7, "text on plum hover"],
    ["champagne-soft", "wine", 7, "text on wine surfaces"],
    ["champagne-soft", "plum", 4.5, "secondary text on plum surfaces"],
    ["plum", "ivory", 4.5, "eyebrows and small headings"],
    ["plum", "sand", 4.5, "eyebrows on panels"],
    ["ivory", "plum", 4.5, "text on plum surfaces"],
    ["ivory", "plum-deep", 7, "text on plum hover"],
    ["champagne-soft", "wine", 7, "text on wine surfaces"],
    ["champagne-soft", "plum", 4.5, "secondary text on plum surfaces"],
    ["ivory", "espresso", 7, "text on dark elements"],
    ["ivory", "espresso-soft", 7, "text on dark hover"],
    ["champagne", "espresso", 4.5, "accent text on dark"],
    ["stone-ink", "ivory", 4.5, "small secondary text"],
    ["stone-ink", "sand", 4.5, "small secondary text on panels"],
    ["stone-ink", "champagne-soft", 4.5, "small secondary text on soft panels"],
    ["stone-ink", "white", 4.5, "small secondary text on cards"],
    ["danger", "ivory", 4.5, "error text"],
    ["stone", "ivory", 3, "large text, icons and indices"],
    ["stone", "sand", 3, "large text and indices on panels"],
    ["stone", "white", 3, "large text, icons and indices on cards"],
  ];

  it.each(pairs)("%s on %s is at least %s:1 (%s)", (foreground, background, minimum) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(minimum);
  });

  // The admin's overview cards lay tints of these over white (.admin-wash). The two strong clouds sit
  // in opposite corners and meet only where both have nearly faded, so the strongest tint in the
  // stylesheet plus ten points is a safe stand-in for the darkest spot behind text.
  // Only the clouds themselves: the box shadows use stronger tints, but no text sits on them.
  const washTints = [...css.matchAll(/radial-gradient\([^\n]*var\(--wash-[ab]\) (\d+)%, transparent\)/g)].map((match) => Number(match[1]));
  const washPeak = (Math.max(...washTints) + 10) / 100;

  it.each(["wine", "plum", "champagne", "champagne-soft", "danger", "stone"])("keeps card text readable on a wash of %s", (name) => {
    expect(washTints.length).toBeGreaterThan(0);
    const mixed = `#${[1, 3, 5]
      .map((i) => Math.round(washPeak * Number.parseInt(token(name).slice(i, i + 2), 16) + (1 - washPeak) * 255).toString(16).padStart(2, "0"))
      .join("")}`;
    expect(contrast(token("espresso-soft"), mixed)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("espresso"), mixed)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps champagne decorative on light grounds (below the text threshold)", () => {
    expect(contrast(token("champagne"), token("ivory"))).toBeLessThan(3);
  });

  it("matches the measurements documented in globals.css", () => {
    expect(contrast(token("espresso"), token("ivory"))).toBeCloseTo(13.1, 0);
    expect(contrast(token("wine"), token("ivory"))).toBeCloseTo(9.5, 0);
    expect(contrast(token("stone-ink"), token("ivory"))).toBeCloseTo(5.9, 0);
    expect(contrast(token("champagne"), token("espresso"))).toBeCloseTo(5.7, 0);
  });
});
