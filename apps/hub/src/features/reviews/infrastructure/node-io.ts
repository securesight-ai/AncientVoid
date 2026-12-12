/**
 * EPIC-P112 T112.30 — hier und nur hier spricht reviews mit
 * node:crypto, node:fs und node:child_process.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import type { ReviewsIo } from "../application/ports.ts";

const execFileAsync = promisify(execFile);

export function createNodeReviewsIo(): ReviewsIo {
  return {
    exists: (path) => existsSync(path),
    readFileUtf8: (path) => readFileSync(path, "utf8"),
    writeFileUtf8: (path, data, opts) => {
      writeFileSync(path, data, opts?.flag ? { flag: opts.flag } : undefined);
    },
    mkdirRecursive: (path) => {
      mkdirSync(path, { recursive: true });
    },
    rename: (from, to) => {
      renameSync(from, to);
    },
    randomUUID,
    gitHeadSha: async (workdir) => {
      try {
        const { stdout } = await execFileAsync("git", ["-C", workdir, "rev-parse", "HEAD"], { timeout: 5000 });
        const sha = stdout.trim();
        return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
      } catch {
        return null;
      }
    },
  };
}
