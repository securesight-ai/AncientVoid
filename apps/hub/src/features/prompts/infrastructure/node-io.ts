/**
 * EPIC-P112 T112.31 — hier und nur hier spricht prompts mit
 * node:child_process, node:fs und node:os.
 */
import { spawn } from "node:child_process";
import { appendFile, mkdir, open, readdir, readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import type { PromptsExecOpts, PromptsIo } from "../application/ports.ts";

function execFile(file: string, args: readonly string[], opts: PromptsExecOpts = {}): Promise<{ stdout: string; stderr: string }> {
  const timeoutMs = opts.timeoutMs;
  const maxBuffer = opts.maxBuffer ?? 1024 * 1024;
  const stdinMode = opts.stdin;
  return new Promise((resolve, reject) => {
    const child = spawn(file, [...args], {
      cwd: opts.cwd,
      env: opts.env,
      stdio: stdinMode === "ignore" ? ["ignore", "pipe", "pipe"] : ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let total = 0;
    let stderr = "";
    const timer = timeoutMs
      ? setTimeout(() => {
          child.kill("SIGTERM");
        }, timeoutMs)
      : null;
    child.stdout?.on("data", (d: Buffer) => {
      total += d.length;
      if (total > maxBuffer) child.kill("SIGTERM");
      else chunks.push(d);
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(Object.assign(err, { stderr }));
    });
    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout: Buffer.concat(chunks).toString(), stderr });
        return;
      }
      // Message shape mirrors node:child_process execFile ("Command failed: …")
      // so enhanceFailure/skipped reasons stay comparable for callers/tests.
      const err = Object.assign(new Error(`Command failed: ${file}`), {
        stderr,
        killed: signal === "SIGTERM",
        signal: signal ?? undefined,
        code,
      });
      reject(err);
    });
    if (stdinMode === "ignore") return;
    if (typeof stdinMode === "string") {
      // Kind kann vor dem Write sterben (Fake-CLI in Tests) — EPIPE sonst
      // als Unhandled Exception den Vitest-Lauf kippen (CI verify).
      child.stdin?.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EPIPE" || err.code === "ERR_STREAM_DESTROYED") return;
      });
      child.stdin?.end(stdinMode);
      return;
    }
    // undefined: Pipe offen lassen (claude) — kein end().
  });
}

export function createNodePromptsIo(): PromptsIo {
  return {
    readFileUtf8: (path) => readFile(path, "utf8"),
    appendFileUtf8: (path, data) => appendFile(path, data, "utf8"),
    mkdir: async (path, opts) => {
      await mkdir(path, opts);
    },
    readdir: async (path) => {
      const entries = await readdir(path, { withFileTypes: true });
      return entries.map((e) => ({
        name: e.name,
        isDirectory: () => e.isDirectory(),
        isFile: () => e.isFile(),
      }));
    },
    realpath: (path) => realpath(path),
    openRead: async (path) => {
      const handle = await open(path, "r");
      return {
        stat: async () => {
          const info = await handle.stat();
          return { isFile: () => info.isFile(), size: info.size };
        },
        read: async (buffer, offset = 0, length = buffer.byteLength, position = 0) => {
          const { bytesRead } = await handle.read(buffer, offset, length, position);
          return { bytesRead };
        },
        close: () => handle.close(),
      };
    },
    readHomeFileUtf8: (path) => readFile(path.replace(/^~(?=\/)/, homedir()), "utf8"),
    execFile,
  };
}
