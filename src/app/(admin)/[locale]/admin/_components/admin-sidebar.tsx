"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

/**
 * The panel's header: a rounded wine sidebar on wide screens, and on narrow ones a bar whose button opens the
 * same content below it. There is one copy of the menu and of the sign-out form at every width.
 * The content is rendered on the server and passed in, so no dictionary reaches the browser here.
 */
export function AdminSidebar({ brand, menuLabel, children }: { brand: ReactNode; menuLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);

  // Next.js keeps a page that was left mounted but hidden; it must not come back with the menu open.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <header className="p-4 pb-0 lg:w-72 lg:shrink-0 lg:pe-0 lg:pb-4">
      <div
        className="admin-rail rounded-panel lg:sticky lg:top-4 lg:flex lg:h-[calc(100dvh-2rem)] lg:flex-col lg:overflow-y-auto"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          setOpen(false);
          toggle.current?.focus();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:py-8">
          {brand}
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((value) => !value)}
            className="inline-flex min-h-11 items-center gap-3 rounded-control border border-ivory/60 px-4 text-sm font-medium lg:hidden"
          >
            <span aria-hidden="true" className="flex w-4 flex-col gap-1">
              <span className={cn("h-px bg-current transition-transform", open && "translate-y-[5px] rotate-45")} />
              <span className={cn("h-px bg-current", open && "opacity-0")} />
              <span className={cn("h-px bg-current transition-transform", open && "-translate-y-[5px] -rotate-45")} />
            </span>
            {menuLabel}
          </button>
        </div>
        <div
          id={id}
          // Following a link closes the menu, also when it leads to the page already shown.
          onClick={(event) => {
            const link = (event.target as Element).closest("a");
            if (!link) return;
            // The link about to be hidden has the focus; on the page already shown nothing else would take it.
            if (open && link.getAttribute("aria-current") === "page") toggle.current?.focus();
            setOpen(false);
          }}
          className={cn(open ? "flex" : "hidden", "flex-col border-t border-ivory/20 lg:flex lg:flex-1 lg:border-t-0")}
        >
          {children}
        </div>
      </div>
    </header>
  );
}
