import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createLocalStorage } from "./local-storage";
import { contentTypeOfKey, isStorageKey, thumbKeyOf } from "./storage";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "fc-storage-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("local storage", () => {
  it("keeps bytes under a key and returns them, and never overwrites a content-addressed key", async () => {
    const storage = createLocalStorage(directory);
    await storage.put("p/ab/abc.webp", Buffer.from("first"));
    await storage.put("p/ab/abc.webp", Buffer.from("second"));
    expect(Buffer.from((await storage.get("p/ab/abc.webp"))!).toString()).toBe("first");
    expect(await storage.get("p/ab/missing.webp")).toBeNull();
    expect(await readdir(join(directory, "p", "ab"))).toEqual(["abc.webp"]); // no temporary files left
  });

  it.each(["../outside.webp", "p/../../outside.webp", "/etc/passwd", "p//x.webp", "P/UPPER.webp", "", "a".repeat(300)])("refuses the key %j and returns nothing for it", async (key) => {
    const storage = createLocalStorage(directory);
    await expect(storage.put(key, Buffer.from("x"))).rejects.toThrow();
    expect(await storage.get(key)).toBeNull();
  });

  it("knows what a key stands for", () => {
    expect(isStorageKey("p/ab/abc.webp")).toBe(true);
    expect(contentTypeOfKey("p/ab/abc.webp")).toBe("image/webp");
    expect(contentTypeOfKey("p/ab/abc.svg")).toBeNull();
    expect(contentTypeOfKey("p/ab/abc.html")).toBeNull();
    expect(thumbKeyOf("p/ab/abc.webp")).toBe("p/ab/abc-480.webp");
  });
});
