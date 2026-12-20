import { headers } from "next/headers";

import { publicEnv } from "@/config/env";
import { checkCsrf } from "@/modules/identity";
import { describeError } from "@/shared/db/describe-error";

/** What a shopper's browser is told when a request is not carried out: only short codes the page has a sentence for. */
export type Refused = { readonly ok: false; readonly codes: readonly string[] };
export const refused = (...codes: string[]): Refused => ({ ok: false, codes });

/** Whether the request comes from this site. Every public Server Action asks first. */
export async function fromThisSite(): Promise<boolean> {
  const h = await headers();
  return checkCsrf({ method: "POST", origin: h.get("origin"), referer: h.get("referer"), secFetchSite: h.get("sec-fetch-site"), siteUrl: publicEnv.NEXT_PUBLIC_SITE_URL }).ok;
}

/** Logs what went wrong without the error itself, and answers with the one code for "try again later". */
export function unavailable(error: unknown): Refused {
  console.error("[storefront] request failed:", describeError(error));
  return refused("unavailable");
}
