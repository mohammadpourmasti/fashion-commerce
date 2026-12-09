import { cookies } from "next/headers";

import { requestFacts, logUnavailable, siteUrl } from "@/app/(admin)/[locale]/admin/_lib/request";
import { getCatalog } from "@/composition/catalog";
import { authorizeStaffChange } from "@/composition/staff-session";
import { getStorage } from "@/composition/store";
import { getIdentity } from "@/modules/identity";
import { AuthorizationError } from "@/shared/kernel/authorization";
import { MAX_UPLOAD_BYTES, processImage } from "@/shared/images/process-image";
import { thumbKeyOf } from "@/shared/storage/storage";

/**
 * Uploads one product picture (ADR-043). Staff only: the request must come from this site, carry a
 * live session, and the person must be allowed to manage media. The picture is checked and
 * rewritten (`processImage`), stored under a name made from its hash, and registered. The same
 * picture sent twice gives the same asset. Answers are JSON with a short code, never a raw error.
 * A Route Handler, not a Server Action, because a picture is larger than an action may carry.
 */

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  try {
    // The multipart envelope adds a little to the file; anything far past the limit, or without a
    // usable length (so its size is unknown), is refused unread.
    const length = Number(request.headers.get("content-length"));
    if (!Number.isFinite(length) || length <= 0) return reply(411, { code: "not_an_image" });
    if (length > MAX_UPLOAD_BYTES + 64 * 1024) return reply(413, { code: "too_large" });

    const identity = getIdentity();
    const change = await authorizeStaffChange(identity, siteUrl, await requestFacts(identity.cookiePolicy.name));
    if (change.status !== "ok") return change.status === "refused" ? reply(403, { code: "refused" }) : reply(401, { code: "signed_out" });
    if (change.cookie) (await cookies()).set(change.cookie.name, change.cookie.value, change.cookie.options);

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) return reply(400, { code: "not_an_image" });

    const processed = await processImage(new Uint8Array(await file.arrayBuffer()));
    if (!processed.ok) return reply(processed.code === "too_large" ? 413 : processed.code === "too_many_pixels" ? 422 : 415, { code: processed.code });
    const { large, thumb } = processed.value;

    const key = `p/${large.sha256.slice(0, 2)}/${large.sha256}.webp`;
    // Permission first: nothing is written for a person who may not upload.
    const catalog = getCatalog();
    const registered = await catalog.media.registerAsset(change.context, { storageKey: key, contentType: "image/webp", byteSize: large.bytes.byteLength, width: large.width, height: large.height, sha256: large.sha256 });
    const store = async () => {
      const storage = getStorage();
      await storage.put(thumbKeyOf(key), thumb.bytes);
      await storage.put(key, large.bytes);
    };
    if (registered.ok) {
      await store();
      return reply(200, { assetId: registered.value.assetId, reused: false });
    }
    // The same picture was uploaded before: use that asset (its files are already stored).
    const same = registered.issues.find((issue) => issue.code === "asset_hash_taken");
    const existing = typeof same?.detail?.assetId === "string" ? same.detail.assetId : null;
    if (existing) {
      await store(); // writes nothing that is already there, and heals a file that went missing
      return reply(200, { assetId: existing, reused: true });
    }
    return reply(409, { code: "unavailable" });
  } catch (error) {
    if (error instanceof AuthorizationError) return reply(403, { code: "denied" });
    logUnavailable(error);
    return reply(500, { code: "unavailable" });
  }
}
