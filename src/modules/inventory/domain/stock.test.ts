import { describe, expect, it } from "vitest";

import { parseQuantity, STOCK_MAX } from "./stock";

describe("a counted quantity typed in the panel", () => {
  it.each([
    ["0", 0],
    ["12", 12],
    [" ۱۲ ", 12],
    ["١٢", 12],
    [String(STOCK_MAX), STOCK_MAX],
  ])("%s is %i", (raw, value) => {
    expect(parseQuantity(raw)).toBe(value);
  });

  it.each(["", " ", "-1", "1.5", "12a", "1,000", String(STOCK_MAX + 1)])("refuses %j", (raw) => {
    expect(parseQuantity(raw)).toBeNull();
  });
});
