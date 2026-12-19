/**
 * Runs the admin end-to-end tests against a throwaway database:
 *
 *   npm run build
 *   npm run test:e2e:admin                 (extra arguments go to Playwright)
 *
 * It needs TEST_DATABASE_URL, a PostgreSQL server where it may create databases and roles. It makes
 * a new database and role, migrates it, creates an owner and a catalog editor with a random password
 * that is never printed, runs Playwright with those, and removes both again. No existing database is
 * touched: DATABASE_URL and AUTH_SECRET are replaced for the tests. This script does not read
 * .env.local; the server it tests still does for variables that are not already set. Interrupting it
 * leaves the throwaway database (fc_test_*) and role (fc_app_*) behind.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { applicationAuthorization } from "../src/composition/authorization";
import { createIdentity } from "../src/modules/identity";
import { createPool } from "../src/shared/db/client";
import { describeError } from "../src/shared/db/describe-error";
import { migrateUp } from "../src/shared/db/migrations";
import { createTestDatabase, type TestDatabase } from "../src/shared/db/testing/test-database";
import { OperatorError } from "../src/shared/lib/operator-error";

import { MIGRATIONS_DIRECTORY } from "./db-env";

const OWNER_EMAIL = "owner@example.test";
const EDITOR_EMAIL = "editor@example.test";

/** The same database, with every connection acting as the least-privilege application role. */
function asApplication(db: TestDatabase): string {
  const url = new URL(db.url);
  url.searchParams.set("options", `-c role=${db.appRole}`);
  return url.toString();
}

async function seed(databaseUrl: string, authSecret: string, password: string): Promise<void> {
  const pool = createPool(databaseUrl, { max: 2 });
  try {
    const identity = createIdentity({ pool, authSecret, siteUrl: "http://localhost:3000" });
    await identity.syncCatalog(applicationAuthorization);
    const owner = await identity.users.bootstrapOwner({ email: OWNER_EMAIL, password });
    if (!owner.ok) throw new OperatorError(`Could not create the owner: ${owner.error.code}`);
    const signed = await identity.login({ email: OWNER_EMAIL, password, ip: null });
    if (!signed.ok) throw new OperatorError("The owner could not sign in.");
    const { context } = await identity.authenticate({ cookieHeader: `session=${signed.token}`, requestId: "e2e-setup", ip: null });
    const editor = await identity.users.createUser(context, { email: EDITOR_EMAIL, password });
    if (!editor.ok) throw new OperatorError(`Could not create the editor: ${editor.error.code}`);
    const assigned = await identity.users.assignRole(context, { userId: editor.userId, roleKey: "catalog_editor" });
    if (!assigned.ok) throw new OperatorError(`Could not give the editor their role: ${assigned.error.code}`);
  } finally {
    await pool.end();
  }
}

/** Answers like Kavenegar's verify lookup and appends what was asked to a file as {to, template, tokens}. */
async function standInForKavenegar(file: string): Promise<{ server: Server; port: number }> {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const form = new URLSearchParams(body);
      const tokens = ["token", "token2", "token3"].map((name) => form.get(name)).filter((value): value is string => value !== null);
      appendFileSync(file, `${JSON.stringify({ to: form.get("receptor"), template: form.get("template") === "avenoor-otp" ? "otp" : "order", tokens })}\n`);
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ return: { status: 200, message: "ok" } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

function playwright(env: NodeJS.ProcessEnv): Promise<number> {
  const child = spawn(process.execPath, ["node_modules/@playwright/test/cli.js", "test", "admin.spec.ts", ...process.argv.slice(2)], { stdio: "inherit", env });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

async function main(): Promise<void> {
  if (!process.env.TEST_DATABASE_URL) throw new OperatorError("Set TEST_DATABASE_URL (see .env.example).");
  const db = await createTestDatabase();
  // Uploaded pictures go to a directory of their own, removed afterwards.
  const mediaDirectory = mkdtempSync(join(tmpdir(), "fc-e2e-media-"));
  // A stand-in for Kavenegar on this machine: it writes each message to a file, so the test can read
  // the code (ADR-049). The shop sends through its real adapter.
  const smsOutbox = join(mediaDirectory, "sms-outbox.jsonl");
  const smsService = await standInForKavenegar(smsOutbox);
  try {
    await migrateUp(db.pool, { directory: MIGRATIONS_DIRECTORY, appRole: db.appRole });
    const databaseUrl = asApplication(db);
    const authSecret = randomBytes(48).toString("base64url");
    const password = randomBytes(24).toString("base64url");
    await seed(databaseUrl, authSecret, password);
    process.exitCode = await playwright({
      ...process.env,
      DATABASE_URL: databaseUrl,
      AUTH_SECRET: authSecret,
      E2E_OWNER_EMAIL: OWNER_EMAIL,
      E2E_EDITOR_EMAIL: EDITOR_EMAIL,
      E2E_STAFF_PASSWORD: password,
      MEDIA_DIR: mediaDirectory,
      SMS_PROVIDER: "kavenegar",
      KAVENEGAR_API_KEY: "e2e-stand-in-key",
      KAVENEGAR_BASE_URL: `http://127.0.0.1:${smsService.port}`,
      E2E_SMS_OUTBOX: smsOutbox,
    });
  } finally {
    smsService.server.close();
    rmSync(mediaDirectory, { recursive: true, force: true });
    await db.cleanup();
  }
}

main().catch((error: unknown) => {
  // Never a raw message: a database error contains the query and its parameters.
  console.error(`Failed: ${describeError(error)}`);
  process.exitCode = 1;
});
