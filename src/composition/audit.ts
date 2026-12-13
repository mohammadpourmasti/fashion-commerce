import { describeForLog } from "@/modules/catalog";
import { getIdentity } from "@/modules/identity";
import type { AuditTrail } from "@/shared/kernel/audit";

/** Adds to a record about a product or a combination what it was called then (ADR-047). */
export function withProductLabels(trail: () => AuditTrail): AuditTrail {
  return {
    async record(tx, ctx, record) {
      const label = record.subject ? await describeForLog(tx, record.subject) : {};
      await trail().record(tx, ctx, { ...record, metadata: { ...label, ...record.metadata } });
    },
  };
}

/**
 * The shop's audit log. Identity is looked up only when something is written, so pages that just
 * read the catalog do not need identity's configuration. Server-only.
 */
export const shopAudit: AuditTrail = withProductLabels(() => getIdentity().audit);
