import type { ReactNode } from "react";
import { Container, Eyebrow, Heading } from "@/shared/ui";
import { HangerIcon } from "./icons";

/** A calm full-width page for features that are visual only so far (bag, account, empty collections). */
export function StatePage({
  eyebrow,
  title,
  body,
  actions,
  aside,
}: {
  eyebrow: string;
  title: string;
  body: string;
  actions: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section aria-labelledby="state-title">
      <Container className="py-20 sm:py-28">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <HangerIcon width="40" height="40" className="mb-5 text-champagne" />
          <Eyebrow>{eyebrow}</Eyebrow>
          <Heading as="h1" id="state-title" className="mt-5 text-espresso">
            {title}
          </Heading>
          <p className="mt-6 max-w-prose text-lead text-muted">{body}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">{actions}</div>
        </div>
        {aside}
      </Container>
    </section>
  );
}
