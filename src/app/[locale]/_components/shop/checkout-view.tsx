"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { cartSubtotalAgainst, lineKey } from "@/shared/cart/cart-lines";
import { CHECKOUT_FIELDS, validateCheckout, type CheckoutError, type CheckoutField, type CheckoutValues } from "@/shared/checkout/checkout-form";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { Button, ButtonLink, Container, Heading } from "@/shared/ui";
import { priceText } from "./product-tile";
import { cartCatalogOf, colorOf, type ShopCatalog } from "./shop-view";
import { useCart } from "./storage";

const empty = Object.fromEntries(CHECKOUT_FIELDS.map((f) => [f, ""])) as CheckoutValues;

const inputProps: Record<CheckoutField, { autoComplete: string; inputMode?: "tel" | "numeric"; ltr?: boolean; wide?: boolean }> = {
  name: { autoComplete: "name", wide: true },
  mobile: { autoComplete: "tel", inputMode: "tel", ltr: true, wide: true },
  province: { autoComplete: "address-level1" },
  city: { autoComplete: "address-level2" },
  address: { autoComplete: "street-address", wide: true },
  postalCode: { autoComplete: "postal-code", inputMode: "numeric", ltr: true },
};

/**
 * Sample checkout: recipient details are validated in the browser and then dropped. Nothing is
 * stored or sent, there are no payment fields, and no order exists afterwards. The form only
 * renders once the browser has read the bag, so it can never be submitted without JavaScript.
 */
export function CheckoutView({
  catalog,
  locale,
  copy,
  shop,
  empty: emptyCart,
}: {
  /** Every product the shop sells, built on the server (ADR-036). */
  catalog: ShopCatalog;
  locale: Locale;
  copy: Dictionary["checkout"];
  shop: Dictionary["shop"];
  empty: Dictionary["cart"];
}) {
  const { lines } = useCart(catalog);
  const [values, setValues] = useState<CheckoutValues>(empty);
  const [errors, setErrors] = useState<Partial<Record<CheckoutField, CheckoutError>>>({});
  const [done, setDone] = useState(false);
  const id = useId();
  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  const errorText: Record<CheckoutError, string> = { required: copy.errorRequired, mobile: copy.errorMobile, postalCode: copy.errorPostalCode };

  if (lines === null) return <p className="py-24 text-center text-muted">{shop.loading}</p>;

  if (done) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <Heading as="h1" className="text-espresso">{copy.doneTitle}</Heading>
        <p className="mt-4 max-w-md text-stone-ink">{copy.doneBody}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href={`/${locale}`}>{copy.backHome}</ButtonLink>
          <Link href={`/${locale}/cart`} className="inline-flex min-h-11 items-center px-4 text-sm underline underline-offset-4">{shop.viewBag}</Link>
        </div>
      </Container>
    );
  }

  if (lines.length === 0) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <Heading as="h1">{emptyCart.emptyTitle}</Heading>
        <div className="mt-8">
          <ButtonLink href={`/${locale}/women`}>{shop.continue}</ButtonLink>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-8 sm:py-12">
      <Heading as="h1" level="title" className="text-espresso">{copy.title}</Heading>
      <p className="mt-4 border border-champagne/60 bg-sand/60 px-4 py-3 text-sm text-espresso">{copy.notice}</p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
        <form
          noValidate
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const found = validateCheckout(values);
            setErrors(found);
            const first = CHECKOUT_FIELDS.find((f) => found[f]);
            if (first) return document.getElementById(`${id}-${first}`)?.focus();
            setValues(empty);
            setDone(true);
            window.scrollTo(0, 0);
          }}
        >
          <h2 className="text-sm font-medium">{number.format(1)}. {copy.recipient}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {CHECKOUT_FIELDS.map((field) => {
              const { autoComplete, inputMode, ltr, wide } = inputProps[field];
              const error = errors[field];
              return (
                <div key={field} className={cn(wide && "sm:col-span-2")}>
                  <label htmlFor={`${id}-${field}`} className="block text-sm">{copy.fields[field]}</label>
                  <input
                    id={`${id}-${field}`}
                    value={values[field]}
                    onChange={(e) => {
                      setValues({ ...values, [field]: e.target.value });
                      setErrors({ ...errors, [field]: undefined });
                    }}
                    autoComplete={autoComplete}
                    inputMode={inputMode}
                    dir={ltr ? "ltr" : undefined}
                    maxLength={field === "address" ? 300 : 80}
                    required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${id}-${field}-error` : undefined}
                    className={cn("mt-1 min-h-12 w-full border bg-ivory px-3 text-base", ltr && "rtl:text-right", error ? "border-danger" : "border-espresso/25")}
                  />
                  {error ? <p id={`${id}-${field}-error`} className="mt-1 text-sm text-danger">{errorText[error]}</p> : null}
                </div>
              );
            })}
          </div>

          <h2 className="mt-8 text-sm font-medium">{number.format(2)}. {copy.delivery}</h2>
          <p className="mt-3 border border-espresso/20 px-4 py-3 text-sm text-stone-ink">{shop.deliveryNote}</p>

          <h2 className="mt-8 text-sm font-medium">{number.format(3)}. {copy.payment}</h2>
          <p className="mt-3 border border-espresso/20 px-4 py-3 text-sm text-stone-ink">{copy.paymentOff}</p>

          <Button type="submit" className="mt-8 w-full justify-center">{copy.finish}</Button>
        </form>

        <aside aria-labelledby={`${id}-summary`} className="bg-sand p-6 lg:sticky lg:top-28">
          <h2 id={`${id}-summary`} className="text-sm font-medium">{copy.summary}</h2>
          <ul className="mt-3 divide-y divide-espresso/15">
            {lines.map((line) => {
              const product = catalog[line.productId]!;
              return (
                <li key={lineKey(line)} className="py-3 text-sm">
                  <p className="flex justify-between gap-3">
                    <span>{product.name[locale]} × {number.format(line.quantity)}</span>
                    <span className="shrink-0">{priceText(locale, product.priceMinor * line.quantity)}</span>
                  </p>
                  <p className="mt-1 text-xs text-stone-ink">
                    {colorOf(product, line.color)?.name[locale]} · {product.models[line.model]![locale]} · {line.size === "one" ? shop.oneSize : <bdi>{line.size}</bdi>}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex justify-between gap-4 border-t border-espresso/25 pt-4 font-medium">
            <span>{shop.subtotal}</span>
            <span>{priceText(locale, cartSubtotalAgainst(lines, cartCatalogOf(catalog)).amountMinor)}</span>
          </p>
          <p className="mt-2 text-xs text-stone-ink">{shop.shippingNote}</p>
          <Link href={`/${locale}/cart`} className="mt-4 inline-block text-sm underline underline-offset-4">{copy.editBag}</Link>
        </aside>
      </div>
    </Container>
  );
}
