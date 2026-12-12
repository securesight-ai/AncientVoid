/**
 * EPIC-P112 T112.28 — hier und nur hier spricht scan mit
 * node:crypto, node:fs/promises und globalem fetch.
 */
import { createHash, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import type { ScanIo } from "../application/ports.ts";

export function createNodeScanIo(): ScanIo {
  return {
    readFile: async (path) => readFile(path, "utf8").catch(() => null),
    appendFile: async (path, data) => {
      await appendFile(path, data, "utf8");
    },
    writeFile: async (path, data) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data, "utf8");
    },
    now: () => new Date(),
    sha256Hex: (content) => createHash("sha256").update(content, "utf8").digest("hex"),
    randomUUID,
    httpGet: (url, init) => fetch(url, init),
  };
}
