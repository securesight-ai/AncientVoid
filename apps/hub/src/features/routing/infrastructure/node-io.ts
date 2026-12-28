import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import type { RoutingJournalIo } from "../application/ports.ts";

export function createNodeRoutingJournalIo(): RoutingJournalIo {
  return {
    randomUUID,
    existsSync,
    mkdirSync: (path) => {
      mkdirSync(path, { recursive: true, mode: 0o700 });
    },
    readFileUtf8: (path) => readFileSync(path, "utf8"),
    appendLine: (path, line) => {
      appendFileSync(path, line, { mode: 0o600, flush: true });
    },
  };
}
