import { describe, expect, it, vi } from "vitest";

import { placeholderLabelsVisible } from "./campaign-media";
import { demoStoreEnabled } from "./shop/demo-enabled";

/** The two server-side gates read process.env; vitest restores stubbed values after each test. */
const CASES: readonly (readonly [string | undefined, string | undefined, boolean])[] = [
  // NODE_ENV, APP_ENV, shown
  ["development", undefined, true],
  ["development", "", true],
  ["development", "development", true],
  ["development", "preview", true],
  ["production", "preview", true],
  ["development", "production", false],
  ["production", undefined, false],
  ["production", "", false],
  ["production", "production", false],
  ["production", "development", false],
  ["development", "Preview", false],
  ["development", "staging", false],
  ["production", "preview ", false],
  [undefined, undefined, false],
  [undefined, "development", false],
  ["staging", undefined, false],
];

describe.each([
  ["demoStoreEnabled", demoStoreEnabled],
  ["placeholderLabelsVisible", placeholderLabelsVisible],
] as const)("%s", (_name, gate) => {
  it.each(CASES)("NODE_ENV=%s APP_ENV=%s gives %s", (nodeEnv, appEnv, expected) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("APP_ENV", appEnv);
    expect(gate()).toBe(expected);
  });
});
