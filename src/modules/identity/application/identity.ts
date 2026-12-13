import type { Pool } from "pg";

import { getServerEnv } from "@/config/env";
import { createDatabase, getPool } from "@/shared/db/client";
import type { AuthorizationCatalog, Authorizer } from "@/shared/kernel/authorization";
import { OperatorError } from "@/shared/lib/operator-error";

import { resolveCookiePolicy } from "../domain/cookie";
import { deriveKeys } from "../domain/keys";
import { createPasswordHasher, DEFAULT_SCRYPT_PARAMS, type PasswordHasher, type ScryptParams } from "../domain/password";

import { createAuditReader } from "./audit-reader";
import { createAuditTrail } from "./audit-trail";
import { createAuthorizer } from "./authorizer";
import { syncAuthorizationCatalog } from "./catalog-sync";
import { createContextFactory } from "./context";
import { createLogin } from "./login";
import { purgeSessions } from "./sessions";
import { purgeThrottle } from "./throttle";
import { createChangePassword } from "./change-password";
import { createUserService } from "./users";

export interface IdentityOptions {
  readonly pool: Pool;
  readonly authSecret: string;
  readonly siteUrl: string;
  readonly hasher?: PasswordHasher;
  readonly scrypt?: ScryptParams;
  readonly now?: () => Date;
}

/** Composition of the identity module. Everything is injected, so tests use a throwaway database and a fake clock. */
export function createIdentity(options: IdentityOptions) {
  const now = options.now ?? (() => new Date());
  const keys = deriveKeys(options.authSecret);
  const cookie = resolveCookiePolicy(options.siteUrl);
  const hasher = options.hasher ?? createPasswordHasher(options.scrypt ?? DEFAULT_SCRYPT_PARAMS);
  const authorizer: Authorizer = createAuthorizer(createDatabase(options.pool));
  const contexts = createContextFactory({ pool: options.pool, keys, cookie, now, authorizer });

  return {
    cookiePolicy: cookie,
    authorizer,
    login: createLogin({ pool: options.pool, keys, cookie, hasher, now }),
    authenticate: contexts.authenticate,
    logout: contexts.logout,
    endPresentedSession: contexts.endPresentedSession,
    sessionCookie: contexts.sessionCookie,
    /** Identity's implementation of the kernel's audit port, for the composition root to pass on. */
    audit: createAuditTrail({ keys, now }),
    users: {
      ...createUserService({ pool: options.pool, hasher, now }),
      /** The signed-in person's own password. */
      changePassword: createChangePassword({ pool: options.pool, keys, hasher, now }),
    },
    /** Reading the log for the admin (needs identity:audit.read). */
    auditLog: createAuditReader(options.pool),
    /**
     * Always pass the application's merged catalog. There is no default on purpose: a sync sets
     * each role's permissions exactly, so a partial catalog would take the other modules'
     * permissions away from the owner role (ADR-037).
     */
    syncCatalog: (catalog: AuthorizationCatalog) => syncAuthorizationCatalog(options.pool, catalog, now),
    /** Housekeeping, safe to run from a scheduled job. */
    async purge(): Promise<{ throttle: number; sessions: number }> {
      const db = createDatabase(options.pool);
      const at = now();
      return { throttle: await purgeThrottle(db, at), sessions: await purgeSessions(db, at) };
    },
  };
}

export type Identity = ReturnType<typeof createIdentity>;

const globalForIdentity = globalThis as typeof globalThis & { __fashionCommerceIdentity?: Identity };

/** Process-wide instance built from the validated server environment. */
export function getIdentity(): Identity {
  if (!globalForIdentity.__fashionCommerceIdentity) {
    const env = getServerEnv();
    if (!env.AUTH_SECRET) throw new OperatorError("AUTH_SECRET is required for authentication");
    globalForIdentity.__fashionCommerceIdentity = createIdentity({
      pool: getPool(),
      authSecret: env.AUTH_SECRET,
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    });
  }
  return globalForIdentity.__fashionCommerceIdentity;
}
