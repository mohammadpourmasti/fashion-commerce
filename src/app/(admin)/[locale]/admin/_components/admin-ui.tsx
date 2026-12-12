import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Eyebrow, Heading } from "@/shared/ui";

/*
 * The admin's own building blocks. Tables, forms and dialogs are added with the first screen that
 * needs them.
 */

/** The surface every panel of the admin sits on. */
export const adminCard = "rounded-card border border-champagne-soft bg-white";

/** The top of a page: where it belongs, its title and one line about it. */
export function PageHeader({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div>
      <Eyebrow className="text-plum!">{eyebrow}</Eyebrow>
      <Heading as="h1" className="mt-3">{title}</Heading>
      <span aria-hidden="true" className="mt-5 block h-px w-12 bg-champagne" />
      {intro ? <p className="mt-5 max-w-prose text-muted">{intro}</p> : null}
    </div>
  );
}

const control = "mt-1.5 block h-11 rounded-control border border-stone bg-white px-3 text-start text-sm text-espresso";

/**
 * A labelled text field. `dir` is for fields whose content has its own direction (an English name
 * on a Persian page). Server-rendered: it holds no state, so ActionForm can read it as plain HTML.
 */
export function Field({
  label,
  name,
  defaultValue,
  required,
  dir,
  type = "text",
  hint,
  className,
  inputMode,
  maxLength,
  autoComplete,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  required?: boolean;
  dir?: "ltr" | "rtl" | "auto";
  type?: "text" | "number" | "color" | "email" | "password";
  hint?: string;
  className?: string;
  inputMode?: "numeric" | "decimal";
  maxLength?: number;
  /** For sign-in details: "off" keeps the browser from filling the signed-in person's own login into another person's form. */
  autoComplete?: string;
}) {
  return (
    <label className={cn("block min-w-0 text-sm font-medium", className)}>
      {label}
      <input name={name} type={type} defaultValue={defaultValue} required={required} dir={dir} inputMode={inputMode} maxLength={maxLength} autoComplete={autoComplete} className={cn(control, type === "color" ? "w-16 p-1" : "w-full")} />
      {hint ? <span className="mt-1 block text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

/** A labelled multi-line text field. */
export function TextArea({ label, name, defaultValue, dir, rows = 4, maxLength, className }: { label: string; name: string; defaultValue?: string; dir?: "ltr" | "rtl"; rows?: number; maxLength?: number; className?: string }) {
  return (
    <label className={cn("block min-w-0 text-sm font-medium", className)}>
      {label}
      <textarea name={name} defaultValue={defaultValue} dir={dir} rows={rows} maxLength={maxLength} className="mt-1.5 block w-full rounded-control border border-stone bg-white px-3 py-2 text-start text-sm text-espresso" />
    </label>
  );
}

/**
 * Checkboxes under a legend. A `locked` choice is shown ticked and cannot be cleared; its value is
 * still sent, so the form always says the whole set.
 */
export function CheckboxGroup({
  legend,
  name,
  options,
  className,
}: {
  legend: string;
  name: string;
  options: readonly { value: string; label: string; checked?: boolean; locked?: boolean; swatch?: string | null }[];
  className?: string;
}) {
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line bg-white px-3 text-sm has-checked:border-wine has-checked:bg-ivory has-disabled:cursor-default">
            <input type="checkbox" name={name} value={o.value} defaultChecked={o.checked || o.locked} disabled={o.locked} className="size-4 accent-wine" />
            {o.locked ? <input type="hidden" name={name} value={o.value} /> : null}
            {o.swatch !== undefined ? <span aria-hidden="true" className={o.swatch ? "size-4 rounded-full border border-line" : "size-4 rounded-full border border-dashed border-stone"} style={o.swatch ? { backgroundColor: o.swatch } : undefined} /> : null}
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A labelled list of choices. */
export function Select({ label, name, options, defaultValue, className }: { label: string; name: string; options: readonly { value: string; label: string }[]; defaultValue?: string; className?: string }) {
  return (
    <label className={cn("block min-w-0 text-sm font-medium", className)}>
      {label}
      <select name={name} defaultValue={defaultValue} className={cn(control, "w-full")}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A titled block of the page, on the admin's card surface. */
export function Panel({ id, title, intro, children, className }: { id: string; title: string; intro?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn(adminCard, "p-5 sm:p-6", className)}>
      <h2 id={id} className="text-title text-wine">{title}</h2>
      {intro ? <p className="mt-1 max-w-prose text-sm text-muted">{intro}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** A short state in words, never in colour alone. */
export function StatusBadge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border border-champagne bg-white px-3 py-1 text-xs font-medium text-espresso", className)}>{children}</span>;
}
