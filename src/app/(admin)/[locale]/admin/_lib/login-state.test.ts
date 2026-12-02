import { describe, expect, it } from "vitest";

import { dictionaries } from "@/shared/i18n/dictionaries";

import { INITIAL_LOGIN_STATE, loginMessage, type LoginState } from "./login-state";

const en = dictionaries.en.admin.login;
const fa = dictionaries.fa.admin.login;
const throttled = (retryAfterSeconds: number): LoginState => ({ status: "throttled", email: "", retryAfterSeconds });

describe("sign-in messages", () => {
  it("say nothing before the first attempt", () => {
    expect(loginMessage(INITIAL_LOGIN_STATE, en, "en-US")).toBeNull();
  });

  it.each(["invalid_input", "invalid_credentials", "refused", "unavailable"] as const)("%s has a message in both languages", (status) => {
    expect(loginMessage({ status, email: "" }, en, "en-US")).toBeTruthy();
    expect(loginMessage({ status, email: "" }, fa, "fa-IR")).toMatch(/[؀-ۿ]/);
  });

  it("give short waits in seconds and longer ones in whole minutes, rounded up", () => {
    expect(loginMessage(throttled(30), en, "en-US")).toContain("30 seconds");
    expect(loginMessage(throttled(0), en, "en-US")).toContain("2 seconds");
    expect(loginMessage(throttled(119), en, "en-US")).toContain("119 seconds");
    expect(loginMessage(throttled(121), en, "en-US")).toContain("3 minutes");
    expect(loginMessage(throttled(900), en, "en-US")).toContain("15 minutes");
  });

  it("use Persian digits in Persian and leave no placeholder", () => {
    expect(loginMessage(throttled(30), fa, "fa-IR")).toContain("۳۰");
    expect(loginMessage(throttled(900), fa, "fa-IR")).not.toContain("{count}");
  });
});
