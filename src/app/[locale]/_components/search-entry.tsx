import { connection } from "next/server";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { SearchToggle } from "./search-toggle";
import { demoStoreEnabled } from "./shop/demo-enabled";

/** The header search, connected to the results page only where the demo shop is shown. */
export async function SearchEntry({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await connection();
  return <SearchToggle {...searchToggleProps(dict)} action={demoStoreEnabled() ? `/${locale}/search` : undefined} />;
}

export function searchToggleProps(dict: Dictionary) {
  return {
    label: dict.nav.search,
    closeLabel: dict.search.close,
    placeholder: dict.search.placeholder,
    submitLabel: dict.search.submit,
    note: dict.search.note,
  };
}
