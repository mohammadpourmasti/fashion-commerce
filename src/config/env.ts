import { z } from "zod";

import { OperatorError } from "@/shared/lib/operator-error";

import { APP_ENVS, assertEnvironment, PREVIEW_ENV_PREFIX, type AppEnv } from "./app-env";

/**
 * Environment validation.
 *
 * - `publicEnv` holds `NEXT_PUBLIC_*` values. They are inlined at build time,
 *   so each one must be referenced statically (`process.env.NEXT_PUBLIC_X`).
 * - `getServerEnv()` holds secrets and must only be called from server code.
 *   It is validated once at boot in `src/instrumentation.ts`.
 *
 * Integrations that are not built yet (database, auth, storage, AI) are
 * optional here; tighten them to required as each module is implemented.
 */

const supportedCurrencies = ["IRR", "USD", "EUR", "AED"] as const;

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  NEXT_PUBLIC_DEFAULT_CURRENCY: z.enum(supportedCurrencies).default("IRR"),
});

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /**
   * Which deployment this is (ADR-032). Unset means `production` in a production build and
   * `development` otherwise. The separation rules in `app-env.ts` are applied by getServerEnv().
   */
  APP_ENV: z.enum(APP_ENVS).optional(),
  /** Preview only: the Basic Auth credentials that protect every request. Refused in any other APP_ENV. */
  PREVIEW_BASIC_AUTH_USER: z.string().optional(),
  PREVIEW_BASIC_AUTH_PASSWORD: z.string().optional(),
  DATABASE_URL: z
    .url()
    .refine((value) => /^postgres(ql)?:\/\//.test(value), "Must be a PostgreSQL connection URL")
    .optional(),
  /** Owner role used only by the migration runner (scripts/db-migrate.ts). Never the app's own URL in production. */
  MIGRATION_DATABASE_URL: z
    .url()
    .refine((value) => /^postgres(ql)?:\/\//.test(value), "Must be a PostgreSQL connection URL")
    .optional(),
  /** Least-privilege role the app connects as; migrations grant it access via fc_app_grant(). */
  DB_APP_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]{0,62}$/, "Must be a lowercase PostgreSQL role name")
    .optional(),
  /** Where uploaded product images are kept (ADR-043). Defaults to ./storage/media; it must be a persistent volume in production. */
  MEDIA_DIR: z.string().min(1).optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).optional(),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters").optional(),
  /**
   * Which service sends text messages (ADR-049). Unset: none, so mobile numbers cannot be confirmed
   * and nobody is texted. "outbox" writes messages to SMS_OUTBOX_FILE for tests and previews and is
   * refused in production.
   */
  SMS_PROVIDER: z.enum(["kavenegar", "outbox"]).optional(),
  KAVENEGAR_API_KEY: z.string().min(10).optional(),
  /** Only for tests: a stand-in for the service on this machine (http://127.0.0.1:port). Never set it in production. */
  KAVENEGAR_BASE_URL: z.url().refine((url) => /^https:\/\/api\.kavenegar\.com\/?$/.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url), "must be Kavenegar or a server on this machine").optional(),
  /** Names of the two verify templates approved in the Kavenegar panel. */
  KAVENEGAR_OTP_TEMPLATE: z.string().min(1).default("avenoor-otp"),
  KAVENEGAR_ORDER_TEMPLATE: z.string().min(1).default("avenoor-order"),
  SMS_OUTBOX_FILE: z.string().min(1).optional(),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
});

export type PublicEnv = z.infer<typeof publicSchema>;
/** The validated server environment; `APP_ENV` is always resolved. */
export type ServerEnv = Omit<z.infer<typeof serverSchema>, "APP_ENV"> & { APP_ENV: AppEnv };

function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`).join("\n");
}

function parse<T extends z.ZodType>(schema: T, input: unknown, label: string): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    // Zod names the variable and the rule, never the value.
    throw new OperatorError(`Invalid ${label} environment variables:\n${formatIssues(result.error)}`);
  }
  return result.data;
}

export const publicEnv: PublicEnv = parse(
  publicSchema,
  {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
    NEXT_PUBLIC_DEFAULT_CURRENCY: process.env.NEXT_PUBLIC_DEFAULT_CURRENCY || undefined,
  },
  "public",
);

let cachedServerEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in the browser");
  }
  if (!cachedServerEnv) {
    const parsed = parse(
      serverSchema,
      Object.fromEntries(
        Object.entries(process.env).map(([key, value]) => [key, value === "" ? undefined : value]),
      ),
      "server",
    );
    // Preview and production must never mix: refuse to run when the combination is inconsistent.
    const appEnv = assertEnvironment({
      nodeEnv: parsed.NODE_ENV,
      appEnv: parsed.APP_ENV,
      previewKeys: Object.entries(process.env)
        .filter(([key, value]) => key.startsWith(PREVIEW_ENV_PREFIX) && value !== undefined && value !== "")
        .map(([key]) => key),
      previewUser: parsed.PREVIEW_BASIC_AUTH_USER,
      previewPassword: parsed.PREVIEW_BASIC_AUTH_PASSWORD,
      databaseUrls: [
        ...(parsed.DATABASE_URL ? [{ name: "DATABASE_URL", url: parsed.DATABASE_URL }] : []),
        ...(parsed.MIGRATION_DATABASE_URL ? [{ name: "MIGRATION_DATABASE_URL", url: parsed.MIGRATION_DATABASE_URL }] : []),
      ],
    });
    cachedServerEnv = { ...parsed, APP_ENV: appEnv };
  }
  return cachedServerEnv;
}
