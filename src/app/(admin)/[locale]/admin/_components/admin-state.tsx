import type { ReactNode } from "react";
import { Heading } from "@/shared/ui";

/** A page that only explains something: no access, not built yet, not available. It never shows sample data. */
export function AdminState({ title, status, body, action }: { title: string; status?: string; body: string; action?: ReactNode }) {
  return (
    <section aria-labelledby="admin-state-title" className="max-w-2xl">
      <Heading as="h1" id="admin-state-title">{title}</Heading>
      {status ? <p className="mt-4 font-medium">{status}</p> : null}
      <p className={status ? "mt-2 max-w-prose text-muted" : "mt-4 max-w-prose text-muted"}>{body}</p>
      {action ? <div className="mt-8">{action}</div> : null}
    </section>
  );
}
