import { CATALOG_PERMISSIONS } from "@/modules/catalog";
import { IDENTITY_PERMISSIONS } from "@/modules/identity";
import type { Permission, RequestContext } from "@/shared/kernel/authorization";

/**
 * The sections of the Command Center and the permission each one needs (ADR-037). The menu and the
 * pages both use this list, so a link and its page can never ask for different permissions. Hiding
 * a link is only a convenience: each page authorizes again, and so does every module service.
 */
export const ADMIN_SECTIONS = [
  { key: "orders", permission: "commerce:orders.read" },
  { key: "products", permission: CATALOG_PERMISSIONS.productsRead },
  // Written out, not imported: this file is reached from the admin's browser code, and the commerce
  // module's index would bring the demo catalogue with it. composition.test.ts checks it matches.
  { key: "discounts", permission: "commerce:discounts.read" },
  { key: "payment", permission: "commerce:payments.manage" },
  { key: "taxonomy", permission: CATALOG_PERMISSIONS.taxonomyManage },
  { key: "media", permission: CATALOG_PERMISSIONS.mediaManage },
  { key: "staff", permission: IDENTITY_PERMISSIONS.usersRead },
  { key: "audit", permission: IDENTITY_PERMISSIONS.auditRead },
] as const satisfies readonly { readonly key: string; readonly permission: Permission }[];

export type AdminSection = (typeof ADMIN_SECTIONS)[number];
export type AdminSectionKey = AdminSection["key"];

export function findAdminSection(key: string): AdminSection | undefined {
  return ADMIN_SECTIONS.find((section) => section.key === key);
}

/** The sections this request may open. Checked with `can`, so building a menu is not logged as a denial. */
export async function visibleSections(ctx: RequestContext): Promise<AdminSectionKey[]> {
  const allowed = await Promise.all(ADMIN_SECTIONS.map((section) => ctx.can(section.permission)));
  return ADMIN_SECTIONS.filter((_, i) => allowed[i]).map((section) => section.key);
}
