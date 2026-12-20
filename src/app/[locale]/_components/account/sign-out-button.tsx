"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/shared/ui";

import { signOutCustomerAction } from "../../_actions/account-actions";

export function SignOutButton({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void signOutCustomerAction().then(
          () => router.refresh(),
          () => setBusy(false),
        );
      }}
    >
      {label}
    </Button>
  );
}
