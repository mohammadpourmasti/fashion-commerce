import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";

import { OperatorError } from "@/shared/lib/operator-error";

import { describeError } from "./describe-error";
import { DatabaseNotConfiguredError } from "./errors";

describe("describeError", () => {
  it("never contains the query, its parameters or the driver's message", () => {
    const cause = Object.assign(new Error("MARKER-CAUSE duplicate key (email)=(MARKER-VALUE)"), { code: "23505", detail: "MARKER-DETAIL" });
    const error = new DrizzleQueryError("select MARKER-SQL from credentials where hash = $1", ["MARKER-PARAMETER"], cause);
    // The reason this helper exists: the message itself does contain them.
    expect(error.message).toContain("MARKER-SQL");
    expect(error.message).toContain("MARKER-PARAMETER");
    expect(describeError(error)).toBe("Error (23505)");
  });

  it("keeps the code of a connection failure", () => {
    expect(describeError(Object.assign(new Error("connect ECONNREFUSED MARKER-HOST"), { code: "ECONNREFUSED" }))).toBe("Error (ECONNREFUSED)");
  });

  it("gives only the name of any other error", () => {
    expect(describeError(new TypeError("MARKER"))).toBe("TypeError");
    expect(describeError(new Error("postgres://user:MARKER@host/db"))).toBe("Error");
  });

  it("does not trust a name or a code that does not look like one", () => {
    const error = Object.assign(new Error("MARKER"), { name: "MARKER postgres://", code: "MARKER postgres://" });
    expect(describeError(error)).toBe("Error");
  });

  it("says nothing about a value that is not an error", () => {
    for (const value of ["MARKER", null, undefined, { message: "MARKER" }]) expect(describeError(value)).toBe("unknown error");
  });

  it("keeps the messages written for an operator", () => {
    expect(describeError(new OperatorError("AUTH_SECRET is required"))).toBe("AUTH_SECRET is required");
    expect(describeError(new DatabaseNotConfiguredError())).toContain("DATABASE_URL is not set");
  });
});
