import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Heading } from "@/shared/ui";
import { adminCard } from "./admin-ui";

/** A page that only explains something: no access, not built yet, not available. It never shows sample data. */
export function AdminState({ title, status, body, action, compact }: { title: string; status?: string; body: string; action?: ReactNode; /** Takes less height, for a page with more below it. */ compact?: boolean }) {
  return (
    <section aria-labelledby="admin-state-title" className={cn(adminCard, "px-5 sm:px-10", compact ? "py-6" : "max-w-2xl py-8 sm:py-10")}>
      <Heading as="h1" id="admin-state-title">{title}</Heading>
      {compact ? null : <span aria-hidden="true" className="mt-5 block h-px w-12 bg-champagne" />}
      {status ? <p className={cn("font-medium", compact ? "mt-3" : "mt-6")}>{status}</p> : null}
      <p className={cn("max-w-prose text-muted", compact ? "mt-1" : "mt-4")}>{body}</p>
      {action ? <div className={compact ? "mt-4" : "mt-8"}>{action}</div> : null}
    </section>
  );
}
