"use client";

import Link from "next/link";
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { CloseIcon, MenuIcon } from "./icons";

type Item = { href: string; label: string };

/**
 * Phone navigation: a full-height panel that fades and rises under the header, with its links
 * revealed in sequence. Closes on Escape and on any link; inert (not focusable) while closed.
 */
export function MobileNav({
  items,
  menuLabel,
  closeLabel,
  navLabel,
  children,
}: {
  items: readonly Item[];
  menuLabel: string;
  closeLabel: string;
  navLabel: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="xl:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? closeLabel : menuLabel}
        onClick={() => setOpen((value) => !value)}
        className="-ms-2 inline-flex size-11 items-center justify-center"
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>

      <div
        id={panelId}
        className="panel fixed inset-x-0 top-16 sm:top-20 bottom-0 z-30 overflow-y-auto bg-ivory px-4 pt-8 pb-10"
        data-open={open}
        inert={!open}
        // Any link inside the panel (collections, language) closes it.
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setOpen(false);
        }}
      >
        <nav aria-label={navLabel}>
          <ul className="divide-y divide-line border-y border-line">
            {items.map((item, i) => (
              <li key={item.href} className="panel-item" style={{ "--i": i } as CSSProperties}>
                <Link href={item.href} className="flex items-center justify-between py-5 font-display text-headline font-light text-espresso">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="panel-item mt-10" style={{ "--i": items.length } as CSSProperties}>
          {children}
        </div>
      </div>
    </div>
  );
}
