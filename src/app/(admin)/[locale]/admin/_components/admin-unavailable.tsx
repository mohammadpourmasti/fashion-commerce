import type { Dictionary } from "@/shared/i18n/dictionaries";
import { buttonClasses } from "@/shared/ui";
import { AdminState } from "./admin-state";

/** Shown when access cannot be checked. An empty href is the page's own address; a plain link loads it again in full. */
export function AdminUnavailable({ dict }: { dict: Dictionary }) {
  const copy = dict.admin.unavailable;
  return (
    <AdminState
      title={copy.title}
      body={copy.body}
      action={
        <a href="" className={buttonClasses()}>
          {dict.errors.retry}
        </a>
      }
    />
  );
}
