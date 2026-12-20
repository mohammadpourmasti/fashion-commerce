import { cookies } from "next/headers";

import { publicEnv } from "@/config/env";
import type { SignedInCustomer } from "@/modules/customers";

import { getCustomers } from "./store";

/**
 * The shopper's cookie (ADR-050). On https it carries the `__Host-` prefix, so a sibling subdomain
 * cannot plant one; plain http is only possible on this machine. It is not the staff cookie: a
 * shopper's session never opens the Command Center.
 */
export function customerCookie(): { readonly name: string; readonly secure: boolean } {
  const secure = new URL(publicEnv.NEXT_PUBLIC_SITE_URL).protocol === "https:";
  return { name: secure ? "__Host-customer" : "customer", secure };
}

/** The signed-in shopper of this request, or null. Throws when the database cannot be asked. Server-only. */
export async function currentCustomer(): Promise<SignedInCustomer | null> {
  const token = (await cookies()).get(customerCookie().name)?.value;
  return token ? getCustomers().resolve(token) : null;
}
