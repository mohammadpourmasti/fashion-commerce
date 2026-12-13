"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui";
import type { ChangeState } from "../_lib/change-state";

const Pending = createContext(false);

/** What a form says when its request never got an answer (connection lost, or the site was updated). */
type FallbackCopy = { readonly failed: string; readonly unavailable: string };
const Fallback = createContext<FallbackCopy>({ failed: "", unavailable: "" });

/** Gives every ActionForm below it the words for a request that got no answer. Set once by the panel's frame. */
export function ChangeCopyProvider({ copy, children }: { copy: FallbackCopy; children: ReactNode }) {
  return <Fallback value={copy}>{children}</Fallback>;
}

/**
 * A form in the panel. It sends its fields to a Server Action and says what happened, next to the
 * form: a success in a status line that is always present (so screen readers announce the change),
 * problems in an alert that takes the focus. What was typed stays when something is wrong;
 * `resetOnSuccess` empties the form after it worked (for "add" forms). Typing again clears the last
 * success, so old confirmations do not pile up.
 */
export function ActionForm({
  action,
  locale,
  resetOnSuccess,
  keepFocus,
  className,
  children,
}: {
  action: (form: FormData) => Promise<ChangeState>;
  locale: string;
  resetOnSuccess?: boolean;
  /** Puts the focus back on the button after a success (for buttons in a row that may move). */
  keepFocus?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<ChangeState>(null);
  const [pending, start] = useTransition();
  const alert = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fallback = useContext(Fallback);
  const router = useRouter();

  // Each answer is a new object, so a repeated problem moves the focus to the message again. After a
  // success the focus goes back to this form's button: a row that moved is rendered in its new place,
  // and the person keeps their place in it (the button stayed focusable while the form was sent).
  useEffect(() => {
    if (state && !state.ok) alert.current?.focus();
    else if (state?.ok && keepFocus) formRef.current?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
  }, [state, keepFocus]);

  return (
    <form
      ref={formRef}
      // Should the page be submitted before its script runs, passwords must not land in the address.
      method="post"
      className={className}
      onInput={() => {
        if (state?.ok) setState(null);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        // A button that cannot act now stays focusable (aria-disabled), so its press is ignored here.
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (pending || submitter?.getAttribute("aria-disabled") === "true") return;
        const form = event.currentTarget;
        const data = new FormData(form);
        data.set("locale", locale);
        start(async () => {
          let result: ChangeState;
          try {
            result = await action(data);
          } catch {
            // The request never got an answer: keep the page and what was typed, and say so here.
            result = { ok: false, message: fallback.failed, problems: [fallback.unavailable] };
          }
          setState(result);
          if (result?.ok && resetOnSuccess) form.reset();
          // A new item opens its own page (for example the editor of a product just created).
          if (result?.ok && result.next) router.push(result.next);
        });
      }}
    >
      <Pending value={pending}>{children}</Pending>
      <p role="status" className={cn("text-sm text-espresso", state?.ok && "mt-3")}>
        {state?.ok ? state.message : ""}
      </p>
      {state && !state.ok ? (
        <div ref={alert} role="alert" tabIndex={-1} className="mt-3 rounded-control border border-danger bg-white px-4 py-3 text-sm text-danger">
          <p className="font-medium">{state.message}</p>
          {state.problems.length ? (
            <ul className="mt-1 list-disc ps-5">
              {state.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

/**
 * The submit button of an ActionForm: while the form is being sent it says so and cannot be pressed.
 * `srLabel` names the item for screen readers when many rows have the same short button text.
 */
export function FormButton({
  label,
  srLabel,
  pendingLabel,
  variant = "wine",
  unavailable,
  className,
}: {
  label: string;
  srLabel?: string;
  /** Shown but not usable now (the first item cannot move up). It stays in place and focusable. */
  unavailable?: boolean;
  pendingLabel: string;
  variant?: "wine" | "secondary" | "primary";
  className?: string;
}) {
  const pending = useContext(Pending);
  return (
    // aria-disabled, not disabled: a disabled button loses the focus, and keyboard users their place.
    <Button type="submit" variant={variant} aria-disabled={pending || unavailable ? true : undefined} className={cn("rounded-control aria-disabled:cursor-not-allowed aria-disabled:opacity-40", className)}>
      {pending && !unavailable ? pendingLabel : label}
      {srLabel ? <span className="sr-only">{` ${srLabel}`}</span> : null}
    </Button>
  );
}
