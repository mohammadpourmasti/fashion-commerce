"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/shared/ui";

/** A form's submit button. While the form is being sent it says so and cannot be pressed again. */
export function SubmitButton({ label, pendingLabel, variant, className }: { label: string; pendingLabel: string; variant?: "primary" | "secondary"; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} className={className} disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}
