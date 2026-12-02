import type { AuditTrail } from "@/shared/kernel/audit";

import type { IdentityKeys } from "../domain/keys";

import { recordAudit } from "./audit";
import { ipHashOf } from "./login";

/** Identity's side of the kernel's audit port: one append-only row in the caller's transaction. */
export function createAuditTrail({ keys, now }: { readonly keys: IdentityKeys; readonly now: () => Date }): AuditTrail {
  return {
    async record(tx, ctx, record) {
      const { actor } = ctx;
      await recordAudit(tx.db, {
        type: record.type,
        actor:
          actor.kind === "user"
            ? { type: "user", id: actor.userId }
            : actor.kind === "system"
              ? { type: "system", id: actor.name }
              : { type: "anonymous" },
        subject: record.subject,
        outcome: record.outcome,
        ipHash: ipHashOf(keys, ctx.ip),
        requestId: ctx.requestId,
        metadata: record.metadata,
        occurredAt: now(),
      });
    },
  };
}
