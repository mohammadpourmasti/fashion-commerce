"use client";

import { useParams } from "next/navigation";
import { defaultLocale, isLocale } from "@/shared/i18n/config";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { Button } from "@/shared/ui";
import { AdminFrame } from "./admin-frame";
import { AdminState } from "./admin-state";

/** Error page of both admin roots, in the admin's frame. Access is unknown here, so it shows no menu and no name. */
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  const params = useParams<{ locale: string }>();
  const locale = params?.locale && isLocale(params.locale) ? params.locale : defaultLocale;
  const dict = dictionaries[locale];
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;

  return (
    <AdminFrame locale={locale} dict={dict} variant="simple">
      <AdminState
        title={dict.errors.errorTitle}
        body={dict.errors.errorBody}
        action={
          <div className="flex flex-wrap items-center gap-6">
            <Button variant="wine" className="rounded-control" onClick={() => retry()}>{dict.errors.retry}</Button>
            {digest ? (
              <p className="text-xs text-muted">
                {dict.errors.reference}: <code dir="ltr">{digest}</code>
              </p>
            ) : null}
          </div>
        }
      />
    </AdminFrame>
  );
}
