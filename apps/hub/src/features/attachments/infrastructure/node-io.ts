/**
 * EPIC-P112 T112.33 — hier und nur hier spricht attachments mit node:fs
 * für Raw-Streams, Stat und lokale Bildbytes.
 */
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import type { AttachmentsIo } from "../application/ports.ts";

export function createNodeAttachmentsIo(): AttachmentsIo {
  return {
    openByteRange: (path, start, end) => ({
      readable: createReadStream(path, { start, end }),
    }),
    realpath: (path) => realpath(path),
    stat: async (path) => {
      const info = await stat(path);
      return { isFile: () => info.isFile(), size: info.size };
    },
    readFile: (path) => readFile(path),
  };
}
