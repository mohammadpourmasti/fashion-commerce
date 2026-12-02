import type { Tx } from "@/shared/db/transaction";

import type { RequestContext } from "./authorization";

/**
 * Audit port (ADR-037). Business modules never import identity, which owns the audit log. They
 * receive an `AuditTrail` from the composition root and record a sensitive change through the
 * same `Tx` that makes it, so the change and its record commit or roll back together.
 *
 * This is not the outbox: domain events tell other modules that something changed, while the
 * audit log answers who did it, and the application can only append to it.
 */
export interface AuditRecord {
  /** Dotted lowercase, e.g. `catalog.product.publish`. */
  readonly type: string;
  readonly subject?: { readonly type: string; readonly id: string };
  readonly outcome: "success" | "failure";
  /** Small, non-secret facts (the database refuses more than 4 KB). Never passwords, tokens or personal data. */
  readonly metadata?: Record<string, string | number | boolean | null>;
}

export interface AuditTrail {
  /** Who, from where and in which request always come from `ctx`, never from the record. */
  record(tx: Tx, ctx: RequestContext, record: AuditRecord): Promise<void>;
}
