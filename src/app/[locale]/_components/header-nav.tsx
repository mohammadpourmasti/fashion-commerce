"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

type Item = { href: string; label: string };

function Links({ items, label, pathname }: { items: readonly Item[]; label: string; pathname: string }) {
  return (
    <nav aria-label={label} className="hidden xl:block">
      <ul className="flex items-center gap-6 text-sm font-medium whitespace-nowrap 2xl:gap-9">
        {items.map((item) => {
          const active = item.href === pathname;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={active ? "border-b-2 border-espresso py-2 text-espresso" : "link-underline py-2 text-espresso"}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function LinksForCurrentPath(props: { items: readonly Item[]; label: string }) {
  return <Links {...props} pathname={usePathname() ?? ""} />;
}

/** Desktop navigation. `usePathname` is runtime data on dynamic routes, hence the Suspense boundary. */
export function HeaderNav(props: { items: readonly Item[]; label: string }) {
  return (
    <Suspense fallback={<Links {...props} pathname="" />}>
      <LinksForCurrentPath {...props} />
    </Suspense>
  );
}
