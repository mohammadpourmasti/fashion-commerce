import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { currentCustomer } from "@/composition/customer-session";
import { getOrders, getPhoneVerification } from "@/composition/store";
import type { MyOrderSummary } from "@/modules/commerce";
import { describeError } from "@/shared/db/describe-error";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { formatMoney, money } from "@/shared/money/money";
import { ButtonLink, Container, Heading } from "@/shared/ui";

import { SignInForm } from "../_components/account/sign-in-form";
import { SignOutButton } from "../_components/account/sign-out-button";
import { StatePage } from "../_components/state-page";

/** Private to one shopper: never indexed. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.title, robots: { index: false, follow: false } };
}

/** A shopper's own page (ADR-050): sign in with a texted code, then the orders placed with that number. */
async function Account() {
  await connection();
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const copy = dict.account;
  const back = <ButtonLink href={`/${locale}`}>{copy.cta}</ButtonLink>;

  let signedIn: Awaited<ReturnType<typeof currentCustomer>>;
  let list: MyOrderSummary[] = [];
  try {
    signedIn = await currentCustomer();
    if (signedIn) list = await getOrders().listForPhone(signedIn.phone);
  } catch (error) {
    console.error("[storefront] account unavailable:", describeError(error));
    return <StatePage eyebrow={copy.title} title={copy.unavailableTitle} body={copy.unavailableBody} actions={back} />;
  }

  if (!signedIn) {
    // Without a text message service no code can be sent.
    if (!getPhoneVerification().available) return <StatePage eyebrow={copy.title} title={copy.closedTitle} body={copy.closedBody} actions={back} />;
    return (
      <Container className="py-16 sm:py-24">
        <div className="mx-auto max-w-md text-center">
          <Heading as="h1" level="title" className="text-espresso">{copy.signInTitle}</Heading>
          <p className="mt-4 text-stone-ink">{copy.signInBody}</p>
          <SignInForm copy={copy} words={dict.order.errors} />
        </div>
      </Container>
    );
  }

  const intl = localeMeta[locale].intl;
  const number = new Intl.NumberFormat(intl, { useGrouping: false });
  const date = new Intl.DateTimeFormat(intl, { dateStyle: "medium" });
  const [before = "", after = ""] = copy.signedInAs.split("{phone}");
  return (
    <Container className="max-w-2xl py-10 sm:py-14">
      <Heading as="h1" level="title" className="text-espresso">{copy.ordersTitle}</Heading>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-stone-ink">
        <p>
          {before}
          <bdi dir="ltr">{signedIn.phone}</bdi>
          {after}
        </p>
        <SignOutButton label={copy.signOut} />
      </div>
      {list.length === 0 ? (
        <p className="mt-10 text-stone-ink">{copy.noOrders}</p>
      ) : (
        <ul className="mt-8 divide-y divide-espresso/15 border-y border-espresso/15">
          {list.map((order) => (
            <li key={order.number}>
              <a href={`/${locale}/account/orders/${order.number}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 hover:text-wine">
                <span>
                  <span className="block font-medium">{copy.orderRow.replace("{number}", number.format(order.number))}</span>
                  <span className="block text-sm text-stone-ink">
                    {dict.order.states[order.state].title} · {copy.placed.replace("{date}", date.format(order.createdAt))}
                  </span>
                </span>
                <span>{formatMoney(money(order.totalMinor, "IRR"), { locale: intl })}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div aria-hidden className="h-96" />}>
      <Account />
    </Suspense>
  );
}
