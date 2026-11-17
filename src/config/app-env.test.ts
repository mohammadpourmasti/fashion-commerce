import { describe, expect, it } from "vitest";

import { assertEnvironment, databaseName, EnvironmentSeparationError, environmentIssues, resolveAppEnv, type EnvironmentInput } from "./app-env";

const PASSWORD = "a-long-preview-password-1";
const base: EnvironmentInput = { nodeEnv: "production", appEnv: undefined, previewKeys: [], previewUser: undefined, previewPassword: undefined, databaseUrls: [] };
const preview: EnvironmentInput = {
  ...base,
  appEnv: "preview",
  previewKeys: ["PREVIEW_BASIC_AUTH_USER", "PREVIEW_BASIC_AUTH_PASSWORD"],
  previewUser: "client",
  previewPassword: PASSWORD,
};
const db = (name: string, database: string) => ({ name, url: `postgresql://user:secret@db.internal:5432/${database}` });

describe("resolveAppEnv", () => {
  it("defaults to production in a production build and development elsewhere", () => {
    expect(resolveAppEnv("production", undefined)).toBe("production");
    expect(resolveAppEnv("development", undefined)).toBe("development");
    expect(resolveAppEnv("test", undefined)).toBe("development");
    expect(resolveAppEnv("production", "preview")).toBe("preview");
    expect(resolveAppEnv("development", "preview")).toBe("preview");
  });
});

describe("databaseName", () => {
  it("reads the database from a URL and never fails on bad input", () => {
    expect(databaseName("postgresql://u:p@h:5432/fashion_preview")).toBe("fashion_preview");
    expect(databaseName("postgresql://u:p@h:5432/")).toBeNull();
    expect(databaseName("not a url")).toBeNull();
  });
});

describe("environmentIssues", () => {
  it("accepts consistent production, development and preview environments", () => {
    expect(environmentIssues(base)).toEqual([]);
    expect(environmentIssues({ ...base, appEnv: "production", databaseUrls: [db("DATABASE_URL", "fashion_commerce")] })).toEqual([]);
    expect(environmentIssues({ ...base, nodeEnv: "development" })).toEqual([]);
    expect(environmentIssues({ ...preview, databaseUrls: [db("DATABASE_URL", "fashion_commerce_preview")] })).toEqual([]);
    expect(environmentIssues({ ...preview, nodeEnv: "development" })).toEqual([]);
  });

  it("refuses to boot a production build with any preview-only setting", () => {
    const issues = environmentIssues({ ...base, previewKeys: ["PREVIEW_BASIC_AUTH_USER", "PREVIEW_DRAFTS"] });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/Preview-only settings are set \(PREVIEW_BASIC_AUTH_USER, PREVIEW_DRAFTS\).*production/);
    expect(environmentIssues({ ...base, appEnv: "production", previewKeys: ["PREVIEW_ANYTHING"] })).toHaveLength(1);
    // development refuses them too: the settings belong to a preview only
    expect(environmentIssues({ ...base, nodeEnv: "development", previewKeys: ["PREVIEW_ANYTHING"] })).toHaveLength(1);
  });

  it("refuses APP_ENV=development in a production build", () => {
    expect(environmentIssues({ ...base, appEnv: "development" }).join()).toMatch(/not allowed in a production build/);
  });

  it("requires valid credentials for a preview", () => {
    expect(environmentIssues({ ...preview, previewUser: undefined, previewPassword: undefined }).join("|")).toMatch(
      /PREVIEW_BASIC_AUTH_USER is required.*PREVIEW_BASIC_AUTH_PASSWORD is required/,
    );
    expect(environmentIssues({ ...preview, previewUser: "a:b" })[0]).toMatch(/PREVIEW_BASIC_AUTH_USER must be/);
    expect(environmentIssues({ ...preview, previewUser: "ab" })[0]).toMatch(/PREVIEW_BASIC_AUTH_USER must be/);
    expect(environmentIssues({ ...preview, previewPassword: "short" })[0]).toMatch(/PREVIEW_BASIC_AUTH_PASSWORD must be 16 to 128/);
    expect(environmentIssues({ ...preview, previewPassword: "x".repeat(129) })[0]).toMatch(/must be 16 to 128/);
    expect(environmentIssues({ ...preview, previewPassword: "x".repeat(16) })).toEqual([]);
  });

  it("keeps preview and production databases apart", () => {
    const wrongPreview = environmentIssues({ ...preview, databaseUrls: [db("DATABASE_URL", "fashion_commerce"), db("MIGRATION_DATABASE_URL", "Fashion_PREVIEW")] });
    expect(wrongPreview).toHaveLength(1);
    expect(wrongPreview[0]).toMatch(/^DATABASE_URL must point at a dedicated preview database/);

    const wrongProduction = environmentIssues({ ...base, databaseUrls: [db("DATABASE_URL", "fashion_preview")] });
    expect(wrongProduction).toHaveLength(1);
    expect(wrongProduction[0]).toMatch(/production must never use one/);
    // development is not restricted
    expect(environmentIssues({ ...base, nodeEnv: "development", databaseUrls: [db("DATABASE_URL", "anything")] })).toEqual([]);
  });

  it("never puts a secret in a message", () => {
    const all = environmentIssues({ ...preview, previewPassword: "SECRET-VALUE-short", previewUser: "x", databaseUrls: [db("DATABASE_URL", "prod")] }).join("\n");
    expect(all).not.toMatch(/SECRET-VALUE|secret@|db\.internal/);
  });
});

describe("assertEnvironment", () => {
  it("returns the resolved environment or throws with every issue", () => {
    expect(assertEnvironment(preview)).toBe("preview");
    expect(assertEnvironment(base)).toBe("production");
    let error: unknown;
    try {
      assertEnvironment({ ...base, previewKeys: ["PREVIEW_X"], databaseUrls: [db("DATABASE_URL", "x_preview")] });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(EnvironmentSeparationError);
    expect((error as EnvironmentSeparationError).issues).toHaveLength(2);
    expect((error as Error).message).toMatch(/Environment separation check failed/);
  });
});
