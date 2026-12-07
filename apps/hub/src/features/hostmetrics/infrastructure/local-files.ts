import { readFile, readdir, realpath } from "node:fs/promises";
import { basename, join } from "node:path";
import type { HostFiles } from "../application/files.ts";

/** Der eigene Host-Baum über node:fs (ADR-0117). */
export function localFiles(root = "/"): HostFiles {
  return {
    async read(path) {
      try {
        return { text: (await readFile(join(root, path), "utf8")).trim(), denied: false };
      } catch (err) {
        const code = (err as { code?: string }).code;
        return { text: null, denied: code === "EACCES" || code === "EPERM" };
      }
    },
    async list(dir) {
      try {
        return (await readdir(join(root, dir))).sort();
      } catch {
        return [];
      }
    },
    async linkName(path) {
      try {
        return basename(await realpath(join(root, path)));
      } catch {
        return null;
      }
    },
  };
}
