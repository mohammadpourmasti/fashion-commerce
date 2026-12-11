import { localeMeta, type Locale } from "@/shared/i18n/config";
import { formatMoney, money } from "@/shared/money/money";

/** An amount in integer rials, written for the shopper in toman (ADR-007). Works on the server and in the browser. */
export const moneyText = (locale: Locale, amountMinor: number): string => formatMoney(money(amountMinor, "IRR"), { locale: localeMeta[locale].intl });
