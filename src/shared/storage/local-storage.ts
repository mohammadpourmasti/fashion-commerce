import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";

import { isStorageKey, type StoragePort } from "./storage";

/**
 * Files in a directory on this machine. A key can never leave the directory: it must match the
 * storage key pattern (no `..`, no `//`, no leading slash) and the resolved path is checked again.
 * Writes go to a temporary file first and are renamed, so a reader never sees half a file.
 */
export function createLocalStorage(directory: string): StoragePort {
  const root = resolve(directory);
  const pathOf = (key: string): string => {
    if (!isStorageKey(key)) throw new Error("invalid storage key");
    const path = resolve(root, ...key.split("/"));
    if (!path.startsWith(root + sep)) throw new Error("storage key escapes the directory");
    return path;
  };

  return {
    async put(key, bytes) {
      const path = pathOf(key);
      try {
        await stat(path);
        return; // content-addressed: already there
      } catch {
        // not there yet
      }
      await mkdir(dirname(path), { recursive: true });
      const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
      try {
        await writeFile(temporary, bytes);
        await rename(temporary, path);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    },
    async get(key) {
      if (!isStorageKey(key)) return null;
      try {
        return await readFile(pathOf(key));
      } catch {
        return null;
      }
    },
  };
}
