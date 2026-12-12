/**
 * EPIC-P112 T112.41 — hier und nur hier spricht swarm mit
 * node:crypto und node:fs(/promises).
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import type { SwarmIo } from "../application/ports.ts";

export function createNodeSwarmIo(): SwarmIo {
  return {
    randomUUID,
    existsSync,
    mkdir: async (path, opts) => {
      await mkdir(path, opts);
    },
    readFileUtf8: (path) => readFile(path, "utf8"),
    writeFileUtf8: async (path, data, opts) => {
      await writeFile(path, data, opts?.flag ? { flag: opts.flag } : undefined);
    },
    rename: async (from, to) => {
      await rename(from, to);
    },
  };
}
