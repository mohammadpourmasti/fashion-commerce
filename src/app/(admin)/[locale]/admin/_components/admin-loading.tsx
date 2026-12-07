import { getDictionary, getLocale } from "@/shared/i18n/server";
import { AdminFrame } from "./admin-frame";

/**
 * Shown while access is checked. The page itself is streamed and a script puts it in place, so
 * without JavaScript this would stay for ever: say why instead of only "Loading…".
 */
export async function AdminLoading() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <AdminFrame locale={locale} dict={dict} busy>
      <p role="status" className="text-muted">{dict.admin.loading}</p>
      <noscript>
        <p className="mt-4 max-w-prose">{dict.admin.needsJavaScript}</p>
      </noscript>
    </AdminFrame>
  );
}
