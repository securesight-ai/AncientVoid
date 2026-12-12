/**
 * EPIC-P112 T112.34 — hier und nur hier spricht voice mit
 * node:child_process, node:fs, node:os und node:path (Homedir-Auflösung).
 */
import { execFile as execFileCb } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { VoiceExecOpts, VoiceIo } from "../application/ports.ts";

const run = promisify(execFileCb);

export function createNodeVoiceIo(): VoiceIo {
  return {
    tmpdir,
    mkdtemp: (prefix) => mkdtemp(prefix),
    writeFile: (path, data) => writeFile(path, data),
    readFile: (path) => readFile(path),
    readFileUtf8: (path) => readFile(path, "utf8"),
    rm: async (path, opts) => {
      await rm(path, opts);
    },
    execFile: async (file, args, opts: VoiceExecOpts = {}) => {
      const result = await run(file, [...args], {
        encoding: "buffer",
        ...(opts.timeoutMs !== undefined ? { timeout: opts.timeoutMs } : {}),
      });
      return {
        stdout: Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout),
        stderr: Buffer.isBuffer(result.stderr) ? result.stderr : Buffer.from(result.stderr),
      };
    },
    resolveHomePath: (path) => resolve(path.replace(/^~(?=\/)/, homedir())),
  };
}
