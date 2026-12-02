/**
 * Deployment environment and its separation rules (ADR-032).
 *
 * Three environments exist: `development` (local), `preview` (a private, password-protected
 * copy for showing work to the client) and `production`. Preview and production must never mix:
 * preview-only settings are refused in any other environment, and a preview must not point at a
 * production database. These rules are pure (no `process.env`), so they are easy to test; the
 * environment loader applies them at boot.
 *
 * Messages never contain secret values.
 */

import { OperatorError } from "@/shared/lib/operator-error";

export const APP_ENVS = ["development", "preview", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/** Every variable that only makes sense in preview starts with this prefix. */
export const PREVIEW_ENV_PREFIX = "PREVIEW_";
export const PREVIEW_AUTH_USER_VAR = "PREVIEW_BASIC_AUTH_USER";
export const PREVIEW_AUTH_PASSWORD_VAR = "PREVIEW_BASIC_AUTH_PASSWORD";

export const PREVIEW_USER_PATTERN = /^[A-Za-z0-9._-]{3,64}$/;
export const PREVIEW_PASSWORD_MIN = 16;
export const PREVIEW_PASSWORD_MAX = 128;

/** The word a preview database name must contain (and a production one must not). */
export const PREVIEW_DATABASE_MARKER = "preview";

export type NodeEnv = "development" | "test" | "production";

/**
 * The environment this process runs as. An unset APP_ENV means `production` in a production
 * build (the strictest choice, so a forgotten variable can never open a preview gate or relax a
 * rule) and `development` otherwise.
 */
export function resolveAppEnv(nodeEnv: NodeEnv, appEnv: AppEnv | undefined): AppEnv {
  return appEnv ?? (nodeEnv === "production" ? "production" : "development");
}

export interface EnvironmentInput {
  readonly nodeEnv: NodeEnv;
  readonly appEnv: AppEnv | undefined;
  /** Names (not values) of every PREVIEW_* variable that is set to a non-empty value. */
  readonly previewKeys: readonly string[];
  readonly previewUser: string | undefined;
  readonly previewPassword: string | undefined;
  /** Database connection URLs that are set, by variable name. */
  readonly databaseUrls: readonly { readonly name: string; readonly url: string }[];
}

/** The database name in a PostgreSQL URL, or null when it cannot be read. Never returns the URL. */
export function databaseName(url: string): string | null {
  try {
    const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
    return name === "" ? null : name;
  } catch {
    return null;
  }
}

/** Every rule that is broken, as messages safe to log. Empty when the environment is consistent. */
export function environmentIssues(input: EnvironmentInput): string[] {
  const issues: string[] = [];
  const appEnv = resolveAppEnv(input.nodeEnv, input.appEnv);

  if (input.nodeEnv === "production" && appEnv === "development") {
    issues.push("APP_ENV=development is not allowed in a production build; use preview or production.");
  }

  if (appEnv !== "preview") {
    if (input.previewKeys.length > 0) {
      issues.push(
        `Preview-only settings are set (${[...input.previewKeys].sort().join(", ")}) but APP_ENV is ${appEnv}; ` +
          `remove them, they are accepted only when APP_ENV=preview.`,
      );
    }
  } else {
    if (!input.previewUser) issues.push(`${PREVIEW_AUTH_USER_VAR} is required when APP_ENV=preview.`);
    else if (!PREVIEW_USER_PATTERN.test(input.previewUser)) {
      issues.push(`${PREVIEW_AUTH_USER_VAR} must be 3 to 64 characters of letters, digits, dot, underscore or hyphen.`);
    }
    if (!input.previewPassword) issues.push(`${PREVIEW_AUTH_PASSWORD_VAR} is required when APP_ENV=preview.`);
    else if (input.previewPassword.length < PREVIEW_PASSWORD_MIN || input.previewPassword.length > PREVIEW_PASSWORD_MAX) {
      issues.push(`${PREVIEW_AUTH_PASSWORD_VAR} must be ${PREVIEW_PASSWORD_MIN} to ${PREVIEW_PASSWORD_MAX} characters.`);
    }
  }

  for (const { name, url } of input.databaseUrls) {
    const database = databaseName(url);
    if (database === null) continue; // an unreadable URL is reported by the schema check
    const marked = database.toLowerCase().includes(PREVIEW_DATABASE_MARKER);
    if (appEnv === "preview" && !marked) {
      issues.push(`${name} must point at a dedicated preview database (the database name must contain "${PREVIEW_DATABASE_MARKER}").`);
    }
    if (appEnv === "production" && marked) {
      issues.push(`${name} points at a preview database; production must never use one.`);
    }
  }

  return issues;
}

export class EnvironmentSeparationError extends OperatorError {
  readonly issues: readonly string[];
  constructor(issues: readonly string[]) {
    super(`Environment separation check failed:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "EnvironmentSeparationError";
    this.issues = issues;
  }
}

/** Returns the resolved environment, or throws EnvironmentSeparationError listing every problem. */
export function assertEnvironment(input: EnvironmentInput): AppEnv {
  const issues = environmentIssues(input);
  if (issues.length > 0) throw new EnvironmentSeparationError(issues);
  return resolveAppEnv(input.nodeEnv, input.appEnv);
}

export interface RuntimeEnvironment {
  readonly nodeEnv: NodeEnv;
  readonly appEnv: AppEnv | undefined;
}

/**
 * Interprets the raw NODE_ENV and APP_ENV strings for the display gates below, failing safe.
 * An unset or empty APP_ENV is left to resolveAppEnv(); any other unrecognised APP_ENV gives
 * null, which callers treat as "show nothing non-public". Only the exact values "development"
 * and "test" count as a non-production NODE_ENV; anything else, including unset, is production.
 */
export function readRuntimeEnvironment(rawNodeEnv: string | undefined, rawAppEnv: string | undefined): RuntimeEnvironment | null {
  const appEnv = APP_ENVS.find((value) => value === rawAppEnv);
  if (appEnv === undefined && rawAppEnv !== undefined && rawAppEnv !== "") return null;
  const nodeEnv: NodeEnv = rawNodeEnv === "development" || rawNodeEnv === "test" ? rawNodeEnv : "production";
  return { nodeEnv, appEnv };
}

/**
 * Allow-list for content that must never reach production: an explicit preview, or development
 * outside a production build. Every other combination is refused, including APP_ENV=development
 * in a production build. This is a second guard; environmentIssues() still rejects bad setups.
 */
function allowsNonPublicContent(nodeEnv: NodeEnv, appEnv: AppEnv | undefined): boolean {
  const resolved = resolveAppEnv(nodeEnv, appEnv);
  if (resolved === "preview") return true;
  return resolved === "development" && (nodeEnv === "development" || nodeEnv === "test");
}

/**
 * Whether the demo storefront (sample products, bag and wishlist, ADR-036) may be shown: development
 * and the private preview only. Production always reads the real catalogue.
 */
export function showsDemoStore(nodeEnv: NodeEnv, appEnv: AppEnv | undefined): boolean {
  return allowsNonPublicContent(nodeEnv, appEnv);
}

/**
 * Whether labelled campaign-image placeholders may be shown (ADR-033). Only development and the
 * private preview may; production never shows placeholder labels, it uses a plain neutral frame.
 * Unset APP_ENV follows resolveAppEnv(), so an unconfigured production build is production.
 */
export function showsCampaignPlaceholders(nodeEnv: NodeEnv, appEnv: AppEnv | undefined): boolean {
  return allowsNonPublicContent(nodeEnv, appEnv);
}
