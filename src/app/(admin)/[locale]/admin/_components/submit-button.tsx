"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui";

/** A form's submit button. While the form is being sent it says so and cannot be pressed again. */
export function SubmitButton({ label, pendingLabel, variant, className }: { label: string; pendingLabel: string; variant?: ComponentProps<typeof Button>["variant"]; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} className={cn("rounded-control", className)} disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}
