import { createHash } from "node:crypto";

import sharp from "sharp";

/**
 * Turns an uploaded picture into what the store keeps (ADR-043). The upload is trusted for
 * nothing: the real format is read from the bytes (never the file name or the browser's claim),
 * only JPEG, PNG, WebP and AVIF are accepted (no SVG or GIF: they can carry scripts or animation),
 * the picture is turned upright, and it is written again as WebP, which drops every piece of
 * metadata (location, camera, owner). A large version (at most 2000 px on a side, never enlarged)
 * and a small one (480 px) are made.
 */

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
/** More pixels than this are refused before decoding (a small file can hold a huge picture). */
export const MAX_INPUT_PIXELS = 60_000_000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
/** sharp reports AVIF as "heif" with AV1 compression; other HEIF files (HEIC) are not accepted. */
const isAllowed = (format: string | undefined, compression: string | undefined) => (format !== undefined && ALLOWED_FORMATS.has(format)) || (format === "heif" && compression === "av1");
export const LARGE_SIDE = 2000;
export const THUMB_SIDE = 480;

export type ProcessedImage = {
  readonly large: { readonly bytes: Buffer; readonly width: number; readonly height: number; readonly sha256: string };
  readonly thumb: { readonly bytes: Buffer };
};

export type ProcessResult = { readonly ok: true; readonly value: ProcessedImage } | { readonly ok: false; readonly code: "too_large" | "not_an_image" | "too_many_pixels" };

const encode = (input: Buffer, side: number, quality: number) =>
  sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
    .rotate() // upright, using the camera's orientation, before the metadata is dropped
    .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer({ resolveWithObject: true });

export async function processImage(input: Uint8Array): Promise<ProcessResult> {
  if (input.byteLength === 0) return { ok: false, code: "not_an_image" };
  if (input.byteLength > MAX_UPLOAD_BYTES) return { ok: false, code: "too_large" };
  const buffer = Buffer.from(input);
  try {
    const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!isAllowed(meta.format, meta.compression)) return { ok: false, code: "not_an_image" };
    if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_INPUT_PIXELS) return { ok: false, code: "too_many_pixels" };
    const [large, thumb] = await Promise.all([encode(buffer, LARGE_SIDE, 84), encode(buffer, THUMB_SIDE, 78)]);
    return {
      ok: true,
      value: {
        large: { bytes: large.data, width: large.info.width, height: large.info.height, sha256: createHash("sha256").update(large.data).digest("hex") },
        thumb: { bytes: thumb.data },
      },
    };
  } catch (error) {
    // sharp reports "pixel limit" in its message; any other failure means the bytes are not a picture it can read.
    return { ok: false, code: error instanceof Error && /pixel limit/i.test(error.message) ? "too_many_pixels" : "not_an_image" };
  }
}
