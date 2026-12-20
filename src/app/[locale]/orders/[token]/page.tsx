import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getOrders } from "@/composition/store";
import type { ShopperOrder } from "@/modules/commerce";
import { describeError } from "@/shared/db/describe-error";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { ButtonLink, Container, Heading } from "@/shared/ui";
import { OrderView } from "../../_components/orders/order-view";

/** The address is a secret link: it is never indexed, and never sent on to another site. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).order.pageTitle, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

type Params = PageProps<"/[locale]/orders/[token]">["params"];

/** One order, for whoever holds its link: where to pay, and afterwards how far it has come (ADR-048). */
async function Order({ params }: { params: Params }) {
  await connection();
  const [{ token }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()]);
  const copy = dict.order;

  let order: ShopperOrder | null;
  try {
    order = await getOrders().view(token);
  } catch (error) {
    console.error("[storefront] order unavailable:", describeError(error));
    return <Message title={copy.pageTitle} body={copy.errors.unavailable} />;
  }
  if (!order) return <Message title={copy.missing} body={copy.missingBody} />;

  return <OrderView order={order} locale={locale} dict={dict} target={{ token }} />;

  function Message({ title, body }: { title: string; body: string }) {
    return (
      <Container className="flex flex-col items-center py-24 text-center">
        <Heading as="h1" level="title" className="text-espresso">{title}</Heading>
        <p className="mt-4 max-w-md text-stone-ink">{body}</p>
        <div className="mt-8">
          <ButtonLink href={`/${locale}`}>{dict.cart.cta}</ButtonLink>
        </div>
      </Container>
    );
  }
}

export default function OrderPage({ params }: PageProps<"/[locale]/orders/[token]">) {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Order params={params} />
    </Suspense>
  );
}
