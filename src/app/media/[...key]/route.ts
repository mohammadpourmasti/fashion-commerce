import { getStorage } from "@/composition/store";
import { contentTypeOfKey, isStorageKey } from "@/shared/storage/storage";

/**
 * Serves a stored picture to browsers (ADR-043). Public, like the store's own images: a key is
 * made from the picture's hash, so it cannot be guessed. Only keys we create are served (a valid
 * key with a picture extension), never a path; the type comes from the key, never from the file;
 * and a stored file can never be run as a page (`nosniff`, no inline script, a sandboxed CSP).
 * The name holds the hash of the content, so a browser may keep it for ever.
 */
export async function GET(_request: Request, context: RouteContext<"/media/[...key]">): Promise<Response> {
  const { key: parts } = await context.params;
  const key = parts.join("/");
  const type = contentTypeOfKey(key);
  if (!type || !isStorageKey(key)) return new Response("Not found", { status: 404 });
  const bytes = await getStorage().get(key);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
