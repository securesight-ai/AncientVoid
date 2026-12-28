/**
 * EPIC-P112 T112.43 — hier und nur hier spricht diagnostics mit
 * node:child_process, node:fs/promises und node:util.
 */
import { execFile } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { DiagnosticsExecOpts, DiagnosticsIo } from "../application/ports.ts";

const run = promisify(execFile);

export function createNodeDiagnosticsIo(): DiagnosticsIo {
  return {
    readFileUtf8: (path) => readFile(path, "utf8"),
    realpath,
    emptyConfig: fileURLToPath(new URL("./empty-config.json", import.meta.url)),
    exists: (path) => stat(path).then(() => true, () => false),
    execFile: async (file, args, opts: DiagnosticsExecOpts = {}) => {
      const pending = run(file, [...args], {
        cwd: opts.cwd,
        timeout: opts.timeout,
        maxBuffer: opts.maxBuffer,
        env: opts.env,
      });
      // Endet das Werkzeug, ohne alles zu lesen (EPIPE), zählt sein Exit-Code, nicht der Schreibfehler.
      pending.child.stdin?.on("error", () => undefined);
      if (opts.input !== undefined) pending.child.stdin?.end(opts.input);
      const { stdout, stderr } = await pending;
      return {
        stdout: typeof stdout === "string" ? stdout : String(stdout),
        stderr: typeof stderr === "string" ? stderr : String(stderr ?? ""),
      };
    },
  };
}
