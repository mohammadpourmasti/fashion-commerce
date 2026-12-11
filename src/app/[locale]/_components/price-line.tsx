import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { moneyText } from "./shop-money";

/**
 * A price for the shop (ADR-045): the price now, with the earlier one crossed out when there is a
 * discount or an earlier price, and "from" when other versions cost more. The crossed-out amount has
 * a hidden label, so a screen reader does not read two prices as one.
 */
export function PriceLine({
  amountMinor,
  wasMinor,
  isRange = false,
  align = "center",
  locale,
  copy,
  className,
}: {
  amountMinor: number;
  wasMinor: number | null;
  isRange?: boolean;
  align?: "center" | "start";
  locale: Locale;
  copy: Dictionary["productPage"];
  className?: string;
}) {
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2", align === "center" ? "justify-center" : "justify-start", className)}>
      {isRange ? <span className="text-sm text-stone-ink">{copy.from}</span> : null}
      <span className="font-medium text-espresso">{moneyText(locale, amountMinor)}</span>
      {wasMinor !== null ? (
        <s className="text-sm text-stone-ink">
          <span className="sr-only">{copy.wasPrice}: </span>
          {moneyText(locale, wasMinor)}
        </s>
      ) : null}
    </p>
  );
}
