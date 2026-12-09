import { catalogAuthorization } from "@/modules/catalog";
import { commerceAuthorization } from "@/modules/commerce";
import { identityCatalog } from "@/modules/identity";
import { inventoryAuthorization } from "@/modules/inventory";
import { mergeCatalogs } from "@/shared/kernel/authorization";

/**
 * Every permission and system role of the application (ADR-016, ADR-037). This is the only catalog
 * that may be synchronised to the database: a sync sets each role's permissions exactly, so
 * synchronising one module's catalog alone would strip the others from the owner role.
 *
 * A module that declares permissions must be added here; `composition.test.ts` checks it.
 */
export const applicationAuthorization = mergeCatalogs(identityCatalog, catalogAuthorization, commerceAuthorization, inventoryAuthorization);
