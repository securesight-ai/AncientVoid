/**
 * EPIC-P112 T112.24 — hier und nur hier spricht dark-factory mit
 * node:fs und node:child_process.
 */
import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { promisify } from "node:util";
import type { DarkFactoryIo } from "../application/ports.ts";

const execFileAsync = promisify(execFile);

export function createNodeDarkFactoryIo(): DarkFactoryIo {
  return {
    existsSync,
    mkdirSync: (path, opts) => {
      mkdirSync(path, opts);
    },
    readFileSyncUtf8: (path) => readFileSync(path, "utf8"),
    writeFileSync: (path, data, opts) => {
      writeFileSync(path, data, opts);
    },
    appendFileSync: (path, data, opts) => {
      appendFileSync(path, data, opts);
    },
    truncateSync,
    renameSync,
    realpathSync,
    byteLength: (text) => Buffer.byteLength(text),
    run: async (argv, cwd) => {
      const { stdout } = await execFileAsync(argv[0]!, argv.slice(1), {
        cwd,
        encoding: "utf8",
        timeout: 60_000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat" },
      });
      return String(stdout);
    },
  };
}
