"use client";

import { useEffect, useRef } from "react";

/**
 * Renews a session that is due for rotation. Server Components cannot set cookies, so the page
 * only reports that renewal is due and the browser asks for it once, through a Server Action.
 * Without JavaScript the session simply keeps its token until it expires.
 */
export function SessionRenewal({ renew }: { renew: () => Promise<void> }) {
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // A failed renewal changes nothing: the current session still works and the next page asks again.
    renew().catch(() => undefined);
  }, [renew]);
  return null;
}
