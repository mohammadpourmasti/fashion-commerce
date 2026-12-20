import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { currentCustomer } from "@/composition/customer-session";
import { getOrders } from "@/composition/store";
import type { ShopperOrder } from "@/modules/commerce";
import { describeError } from "@/shared/db/describe-error";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink, Container, Heading } from "@/shared/ui";

import { OrderView } from "../../../_components/orders/order-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).order.pageTitle, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** One of a signed-in shopper's own orders (ADR-050); an order of another number is simply not found. */
async function MyOrder({ params }: { params: PageProps<"/[locale]/account/orders/[number]">["params"] }) {
  await connection();
  const [{ number: typed }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()]);
  const back = (
    <div className="mt-8">
      <ButtonLink href={`/${locale}/account`}>{dict.account.backToOrders}</ButtonLink>
    </div>
  );
  const message = (title: string, body: string) => (
    <Container className="flex flex-col items-center py-24 text-center">
      <Heading as="h1" level="title" className="text-espresso">{title}</Heading>
      <p className="mt-4 max-w-md text-stone-ink">{body}</p>
      {back}
    </Container>
  );

  let order: ShopperOrder | null = null;
  const number = /^\d{1,9}$/.test(typed) ? Number(typed) : null;
  try {
    const customer = await currentCustomer();
    if (!customer) return message(dict.account.signInTitle, dict.order.errors.sign_in_needed);
    if (number !== null) order = await getOrders().viewForPhone(customer.phone, number);
  } catch (error) {
    console.error("[storefront] account order unavailable:", describeError(error));
    return message(dict.account.unavailableTitle, dict.account.unavailableBody);
  }
  if (!order || number === null) return message(dict.order.missing, dict.account.noOrders);
  return (
    <>
      <OrderView order={order} locale={locale} dict={dict} target={{ number }} />
      <Container className="max-w-2xl pb-14">{back}</Container>
    </>
  );
}

export default function MyOrderPage({ params }: PageProps<"/[locale]/account/orders/[number]">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <MyOrder params={params} />
    </Suspense>
  );
}
