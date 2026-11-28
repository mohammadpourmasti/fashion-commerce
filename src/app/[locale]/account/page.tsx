import type { Metadata } from "next";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink } from "@/shared/ui";
import { StatePage } from "../_components/state-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.title };
}

/** Visual route only: customer sign-in has no HTTP routes or UI yet. */
export default async function AccountPage() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <StatePage
      eyebrow={dict.account.title}
      title={dict.account.emptyTitle}
      body={dict.account.emptyBody}
      actions={<ButtonLink href={`/${locale}`}>{dict.account.cta}</ButtonLink>}
    />
  );
}
