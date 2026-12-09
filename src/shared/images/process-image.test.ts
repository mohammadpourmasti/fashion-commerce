import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { MAX_UPLOAD_BYTES, processImage } from "./process-image";

const solid = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 107, g: 37, b: 45 } } });

describe("an uploaded picture", () => {
  it.each([
    ["jpeg", () => solid(40, 30).jpeg().toBuffer()],
    ["png", () => solid(40, 30).png().toBuffer()],
    ["webp", () => solid(40, 30).webp().toBuffer()],
    ["avif", () => solid(40, 30).avif().toBuffer()],
  ])("is accepted as %s and kept as WebP, never enlarged", async (_name, make) => {
    const result = await processImage(await make());
    if (!result.ok) throw new Error(result.code);
    expect(result.value.large).toMatchObject({ width: 40, height: 30 });
    expect((await sharp(result.value.large.bytes).metadata()).format).toBe("webp");
    expect(result.value.large.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is made smaller to fit 2000 px and 480 px", async () => {
    const result = await processImage(await solid(3000, 1500).png().toBuffer());
    if (!result.ok) throw new Error(result.code);
    expect(result.value.large).toMatchObject({ width: 2000, height: 1000 });
    expect(await sharp(result.value.thumb.bytes).metadata()).toMatchObject({ width: 480, height: 240 });
  });

  it("loses its metadata and is turned upright", async () => {
    const tagged = await solid(40, 20).jpeg().withMetadata({ orientation: 6 }).withExif({ IFD0: { Copyright: "private owner" } }).toBuffer();
    expect(await sharp(tagged).metadata()).toMatchObject({ orientation: 6 });
    expect((await sharp(tagged).metadata()).exif).toBeDefined();
    const result = await processImage(tagged);
    if (!result.ok) throw new Error(result.code);
    const out = await sharp(result.value.large.bytes).metadata();
    expect(out.exif).toBeUndefined();
    expect(out.orientation).toBeUndefined();
    // Orientation 6 means "rotate a quarter turn": the 40 x 20 picture is stored 20 x 40.
    expect(result.value.large).toMatchObject({ width: 20, height: 40 });
  });

  it("gives the same hash for the same picture, so a repeated upload is recognised", async () => {
    const bytes = await solid(40, 30).png().toBuffer();
    const [a, b] = await Promise.all([processImage(bytes), processImage(bytes)]);
    expect(a.ok && b.ok && a.value.large.sha256 === b.value.large.sha256).toBe(true);
  });

  it.each([
    ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>')],
    ["text", Buffer.from("hello, not a picture")],
    ["a PDF", Buffer.from("%PDF-1.4\n%fake")],
    ["nothing", Buffer.alloc(0)],
  ])("refuses %s", async (_name, bytes) => {
    expect(await processImage(bytes)).toEqual({ ok: false, code: "not_an_image" });
  });

  it("refuses a GIF", async () => {
    expect(await processImage(await solid(10, 10).gif().toBuffer())).toEqual({ ok: false, code: "not_an_image" });
  });

  it("refuses a file that is too large before reading it", async () => {
    expect(await processImage(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).toEqual({ ok: false, code: "too_large" });
  });

  it("refuses a small file that holds an enormous picture", async () => {
    const huge = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(huge.byteLength).toBeLessThan(MAX_UPLOAD_BYTES);
    expect(await processImage(huge)).toEqual({ ok: false, code: "too_many_pixels" });
  });
});
