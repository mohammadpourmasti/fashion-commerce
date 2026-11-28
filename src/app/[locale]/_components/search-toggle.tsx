"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, SearchIcon } from "./icons";

/**
 * Search entry. With an `action` the query opens that results page; without one (no search backend
 * in production yet) submitting only shows a note and never fakes results. The panel fades and
 * rises, and is inert while closed.
 */
export function SearchToggle({
  label,
  closeLabel,
  placeholder,
  submitLabel,
  note,
  action,
}: {
  label: string;
  closeLabel: string;
  placeholder: string;
  submitLabel: string;
  note: string;
  action?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? closeLabel : label}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-11 items-center justify-center transition-colors hover:text-stone-ink"
      >
        {open ? <CloseIcon /> : <SearchIcon />}
      </button>

      <div
        id={panelId}
        data-open={open}
        inert={!open}
        className="panel absolute inset-x-0 top-full z-20 border-b border-line bg-ivory"
      >
        <div className="mx-auto w-full max-w-page px-4 py-6 sm:px-8 lg:px-12">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              const query = input.current?.value.trim() ?? "";
              if (!action) return setSubmitted(true);
              if (!query) return;
              setOpen(false);
              router.push(`${action}?q=${encodeURIComponent(query)}`);
            }}
            className="panel-item flex items-center gap-4 border-b border-espresso pb-3"
          >
            <label htmlFor={`${panelId}-q`} className="sr-only">
              {label}
            </label>
            <input
              ref={input}
              id={`${panelId}-q`}
              type="search"
              name="q"
              autoComplete="off"
              placeholder={placeholder}
              className="min-w-0 flex-1 bg-transparent font-display text-title outline-none placeholder:text-stone-ink"
            />
            <button type="submit" className="text-sm font-medium text-espresso">
              {submitLabel}
            </button>
          </form>
          <p role="status" className="mt-4 text-sm text-stone-ink">
            {submitted ? note : " "}
          </p>
        </div>
      </div>
    </>
  );
}
