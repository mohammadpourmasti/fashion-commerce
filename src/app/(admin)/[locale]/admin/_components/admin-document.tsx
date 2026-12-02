import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicEnv } from "@/config/env";
import { getDirection } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { fontVariables } from "@/shared/ui/fonts";
import "../../../../globals.css";

/**
 * The HTML document of the admin's two root layouts: the panel and the sign-in page (ADR-037).
 *
 * They are separate roots on purpose. With Cache Components, Next.js keeps the pages of one root
 * mounted but hidden after a client navigation. Under a shared root, the sign-in form would stay in
 * the page with the typed password after signing in, and the panel would stay behind the sign-in
 * form after signing out. Moving between two roots is a full page load, which leaves nothing. An
 * end-to-end test covers both directions.
 *
 * Neither root shares the store's header, footer or cart code, and neither checks access: pages do.
 */
export async function AdminDocument({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={getDirection(locale)} className={fontVariables}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}

export async function adminMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return {
    metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
    title: { default: `${dict.admin.title} — ${dict.meta.title}`, template: `%s — ${dict.admin.title}` },
    robots: { index: false, follow: false },
  };
}
