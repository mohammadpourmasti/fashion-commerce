import type { ModuleDescriptor } from "@/shared/kernel/module";

/**
 * Identity & access — public API.
 *
 * Authentication, sessions, staff and customer accounts, roles and permissions (RBAC).
 *
 * Other code imports only from "@/modules/identity". Internals (domain,
 * application services, persistence adapters) live in subfolders and are
 * re-exported here deliberately.
 */
export const identityModule = {
  name: "identity",
  summary: "Authentication, sessions, staff and customer accounts, roles and permissions (RBAC).",
  owns: ["user", "session", "role", "permission"],
  dependsOn: [],
} as const satisfies ModuleDescriptor;

export { createIdentity, getIdentity, type Identity, type IdentityOptions } from "./application/identity";
export { identityCatalog, IDENTITY_PERMISSIONS, OWNER_ROLE } from "./domain/catalog";
export { checkCsrf } from "./domain/csrf";
export { assertSecureSiteUrl, InsecureSiteUrlError, type SessionCookieWrite } from "./domain/cookie";
export { normalizeEmail } from "./domain/email";
export type { LoginResult } from "./application/login";
export type { ChangePasswordResult } from "./application/change-password";
export type { IdentityError, RoleView, StaffMember } from "./application/users";
export { AUDIT_PAGE_SIZE, type AuditPage, type AuditView } from "./application/audit-reader";
export { PASSWORD_MIN_LENGTH } from "./domain/password";
