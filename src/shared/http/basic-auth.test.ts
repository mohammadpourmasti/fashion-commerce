import { describe, expect, it } from "vitest";

import { parseBasicAuth, verifyBasicAuth } from "./basic-auth";

const header = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`, "utf8").toString("base64")}`;
const expected = { user: "client", password: "correct horse battery staple" };

describe("parseBasicAuth", () => {
  it("decodes user and password, keeping colons inside the password", () => {
    expect(parseBasicAuth(header("client", "pa:ss:word"))).toEqual({ user: "client", password: "pa:ss:word" });
    expect(parseBasicAuth(header("کاربر", "گذرواژه-طولانی"))).toEqual({ user: "کاربر", password: "گذرواژه-طولانی" });
    expect(parseBasicAuth(header("client", ""))).toEqual({ user: "client", password: "" });
  });

  it("accepts the scheme in any case and rejects anything malformed", () => {
    expect(parseBasicAuth(header("a", "b").replace("Basic", "basic"))).toEqual({ user: "a", password: "b" });
    for (const bad of [null, undefined, "", "Basic", "Basic ", "Bearer abc", "Basic !!!", `Basic ${Buffer.from("nocolon").toString("base64")}`]) {
      expect(parseBasicAuth(bad)).toBeNull();
    }
  });
});

describe("verifyBasicAuth", () => {
  it("accepts exactly the expected credentials", () => {
    expect(verifyBasicAuth(header(expected.user, expected.password), expected)).toBe(true);
  });

  it("rejects a wrong user, a wrong password, near misses and missing headers", () => {
    expect(verifyBasicAuth(header("other", expected.password), expected)).toBe(false);
    expect(verifyBasicAuth(header(expected.user, "wrong"), expected)).toBe(false);
    expect(verifyBasicAuth(header(expected.user, `${expected.password} `), expected)).toBe(false);
    expect(verifyBasicAuth(header(expected.user, expected.password.toUpperCase()), expected)).toBe(false);
    expect(verifyBasicAuth(header("", ""), expected)).toBe(false);
    expect(verifyBasicAuth(null, expected)).toBe(false);
    expect(verifyBasicAuth("Bearer token", expected)).toBe(false);
  });

  it("does not accept an empty expectation matched by a missing header", () => {
    expect(verifyBasicAuth(null, { user: "", password: "" })).toBe(false);
  });
});
