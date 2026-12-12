/**
 * EPIC-P112 T112.36 — hier und nur hier spricht system mit
 * node:child_process, node:fs und node:path.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SystemIo } from "../application/ports.ts";

const repoRoot = fileURLToPath(new URL("../../../../../../", import.meta.url));

export function createNodeSystemIo(): SystemIo {
  return {
    resolve: (...parts) => resolve(...parts),
    defaultRepoRoot: () => repoRoot,
    execGit(cwd, args) {
      try {
        return execFileSync("git", [...args], {
          cwd,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim();
      } catch {
        return null;
      }
    },
    readFileUtf8: (path) => readFileSync(path, "utf8"),
    now: () => Date.now(),
  };
}
