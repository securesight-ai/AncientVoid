/**
 * EPIC-P112 T112.42 — hier und nur hier spricht entire mit
 * node:child_process, node:fs und node:util.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { promisify } from "node:util";
import type { EntireExecOpts, EntireIo } from "../application/ports.ts";

const run = promisify(execFile);

export function createNodeEntireIo(): EntireIo {
  return {
    existsSync,
    mkdirSync: (path, opts) => {
      mkdirSync(path, opts);
    },
    execFile: async (file, args, opts: EntireExecOpts = {}) => {
      const call = run(file, [...args], {
        cwd: opts.cwd,
        timeout: opts.timeout,
        killSignal: opts.killSignal,
        maxBuffer: opts.maxBuffer,
        env: opts.env,
      });
      call.child.stdin?.end();
      const { stdout, stderr } = await call;
      return {
        stdout: typeof stdout === "string" ? stdout : String(stdout),
        stderr: typeof stderr === "string" ? stderr : String(stderr ?? ""),
      };
    },
  };
}
