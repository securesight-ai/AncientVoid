/**
 * EPIC-P112 T112.29 — hier und nur hier spricht code mit node:fs für
 * Pfadanker und Raw-Streams.
 */
import { createReadStream } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import type { CodeIo } from "../application/ports.ts";

export function createNodeCodeIo(): CodeIo {
  return {
    probePath: async (path) => {
      try {
        await lstat(path);
        return "exists";
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR" || code === "ENAMETOOLONG") return "missing";
        return "fatal";
      }
    },
    realpath: (path) => realpath(path),
    openByteRange: (path, start, end) => ({
      readable: createReadStream(path, { start, end }),
    }),
  };
}
