import type { Metadata, Viewport } from "next";
import { locales } from "@/shared/i18n/config";
import { AdminDocument, adminMetadata } from "../_components/admin-document";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  return adminMetadata();
}

export const viewport: Viewport = { themeColor: "#ffffff" };

/** Root layout of the signed-in pages. Keep it apart from the sign-in root: see `AdminDocument`. */
export default function PanelLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return <AdminDocument>{children}</AdminDocument>;
}
