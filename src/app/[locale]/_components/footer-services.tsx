import { connection } from "next/server";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { ServiceNav } from "./service-nav";
import { demoStoreEnabled } from "./shop/demo-enabled";

/** A row of customer-care links inside the footer panel, shown only with the sample shop. */
export async function FooterServices({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await connection();
  if (!demoStoreEnabled()) return null;
  return (
    <div className="mt-8 border-t border-sand pt-4">
      <ServiceNav locale={locale} dict={dict} className="flex flex-wrap gap-x-6" linkClassName="py-3" />
    </div>
  );
}
