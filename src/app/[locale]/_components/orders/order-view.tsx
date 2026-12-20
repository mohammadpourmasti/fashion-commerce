import type { ShopperOrder } from "@/modules/commerce";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { formatMoney, money } from "@/shared/money/money";
import { Container, Heading } from "@/shared/ui";

import { PaymentStep } from "./payment-step";

/**
 * One order as its owner sees it: where it stands, where to pay, the pieces and the totals. Used for
 * the secret link (ADR-048) and for a signed-in customer's own orders (ADR-050); `target` says which
 * of the two the tracking number is reported through.
 */
export function OrderView({ order, locale, dict, target }: { order: ShopperOrder; locale: Locale; dict: Dictionary; target: { readonly token: string } | { readonly number: number } }) {
  const copy = dict.order;
  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl, { useGrouping: false });
  const price = (minor: number) => formatMoney(money(minor, "IRR"), { locale: intl });
  const state = copy.states[order.state];

  return (
    <Container className="max-w-2xl py-10 sm:py-14">
      <Heading as="h1" level="title" className="text-espresso">{copy.orderTitle.replace("{number}", number.format(order.number))}</Heading>
      <div role="status" className="mt-4">
        <p className="font-medium text-wine">{state.title}</p>
        <p className="mt-1 text-sm text-stone-ink">{state.body}</p>
      </div>
      {"token" in target && order.state !== "cancelled" ? <p className="mt-4 border border-champagne/60 bg-sand/60 px-4 py-3 text-sm text-espresso">{copy.keepLink}</p> : null}

      {order.state === "awaiting_payment" && order.payTo ? (
        <PaymentStep target={target} payTo={order.payTo} amount={{ toman: price(order.totalMinor), rial: copy.payRial.replace("{amount}", new Intl.NumberFormat(intl).format(order.totalMinor)), tomanDigits: String(Math.round(order.totalMinor / 10)), rialDigits: String(order.totalMinor) }} copy={copy} />
      ) : order.state === "expired" ? (
        // Too late to pay, but not too late to say that the money was sent: no card, only the tracking number.
        <PaymentStep target={target} payTo={null} amount={null} copy={copy} />
      ) : null}
      {order.contact ? (
        <p className="mt-6 text-sm">
          {copy.contact}: <bdi className="font-medium">{order.contact}</bdi>
        </p>
      ) : null}
      {order.paymentReference ? (
        <p className="mt-6 text-sm">
          {copy.referenceLabel}: <bdi dir="ltr" className="font-medium">{order.paymentReference}</bdi>
        </p>
      ) : null}

      <h2 className="mt-10 text-sm font-medium">{copy.summary}</h2>
      <ul className="mt-3 divide-y divide-espresso/15 border-y border-espresso/15">
        {order.lines.map((line) => {
          const options = locale === "fa" ? line.optionsFa : line.optionsEn;
          return (
            <li key={`${line.sku}-${options}`} className="flex justify-between gap-4 py-3 text-sm">
              <span className="min-w-0">
                <bdi>{locale === "fa" ? line.nameFa : line.nameEn}</bdi>
                {options ? <span className="text-stone-ink"> · {options}</span> : null}
                <span className="text-stone-ink"> × {number.format(line.quantity)}</span>
              </span>
              <span className="shrink-0">{price(line.unitMinor * line.quantity)}</span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt>{copy.subtotal}</dt>
          <dd>{price(order.subtotalMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>{copy.shipping}</dt>
          <dd>{order.shippingMinor === 0 ? copy.freeShipping : price(order.shippingMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4 text-base font-medium">
          <dt>{copy.total}</dt>
          <dd>{price(order.totalMinor)}</dd>
        </div>
      </dl>
    </Container>
  );
}
