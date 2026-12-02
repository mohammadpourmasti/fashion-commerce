/**
 * Makes the database's permissions and system roles match the code (ADR-037). Run it after a
 * deployment that adds or changes permissions; existing accounts, role assignments and custom
 * roles are kept. Idempotent. Uses DATABASE_URL (the app role) and needs migration 0002.
 */
import { describeError } from "../src/shared/db/describe-error";

import { loadLocalEnv } from "./db-env";

loadLocalEnv();

async function main(): Promise<void> {
  const [{ getPool, closePool }, { syncAuthorizationCatalog }, { applicationAuthorization }] = await Promise.all([
    import("../src/shared/db/client"),
    import("../src/modules/identity/application/catalog-sync"),
    import("../src/composition/authorization"),
  ]);
  try {
    await syncAuthorizationCatalog(getPool(), applicationAuthorization);
    console.log(`Synchronised ${applicationAuthorization.permissions.length} permissions and ${applicationAuthorization.roles.length} roles.`);
  } finally {
    await closePool();
  }
}

main().catch((error: unknown) => {
  // Never a raw message: a database error contains the query and its parameters.
  console.error(`Failed: ${describeError(error)}`);
  process.exitCode = 1;
});
