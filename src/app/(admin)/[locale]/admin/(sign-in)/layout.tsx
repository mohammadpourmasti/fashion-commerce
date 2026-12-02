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

/** Root layout of the sign-in page. Keep it apart from the panel's root: see `AdminDocument`. */
export default function SignInLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return <AdminDocument>{children}</AdminDocument>;
}
