/**
 * EPIC-P112 T112.25 — hier und nur hier spricht media mit
 * node:fs, node:crypto, node:child_process und node:net.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawnArgv } from "@ancientvoid/contracts";
import type { MediaIo, MediaToolOptions, MediaToolResult } from "../application/ports.ts";

const MAX_CAPTURE = 64 * 1024 * 1024;

function runTool(cmd: string, args: readonly string[], opts: MediaToolOptions = {}): Promise<MediaToolResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new Error("abgebrochen"));
    const start = spawnArgv(cmd, args);
    const child = spawn(start.file, start.args, { stdio: ["ignore", "pipe", "pipe"], ...(opts.cwd ? { cwd: opts.cwd } : {}), ...(start.shell ? { shell: true } : {}) });
    const out: Buffer[] = [];
    let outLen = 0;
    let err = "";
    let partial = "";
    const lines = (chunk: string) => {
      if (!opts.onLine) return;
      const text = partial + chunk;
      const parts = text.split(/\r|\n/);
      partial = parts.pop() ?? "";
      for (const p of parts) if (p.trim()) opts.onLine(p);
    };
    child.stdout.on("data", (b: Buffer) => {
      if (outLen < MAX_CAPTURE) {
        out.push(b);
        outLen += b.length;
      }
      if (!opts.binary) lines(b.toString("utf8"));
    });
    child.stderr.on("data", (b: Buffer) => {
      const s = b.toString("utf8");
      if (err.length < 1_000_000) err += s;
      lines(s);
    });
    const kill = () => child.kill("SIGTERM");
    opts.signal?.addEventListener("abort", kill, { once: true });
    const timer = opts.timeoutMs ? setTimeout(kill, opts.timeoutMs) : null;
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject((e as NodeJS.ErrnoException).code === "ENOENT" ? new Error(`${cmd} ist nicht installiert`) : e);
    });
    child.on("close", (code, sig) => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      const bytes = Buffer.concat(out);
      if (opts.signal?.aborted) return reject(new Error("abgebrochen"));
      if (code !== 0) {
        const tail = err.trim().split("\n").filter((l) => /error|fehler|unable|not |denied|private|unavailable/i.test(l)).slice(-2).join(" · ") || err.trim().split("\n").slice(-1)[0] || "";
        return reject(new Error(`${cmd} ${sig ? `beendet (${sig})` : `Exit ${code}`}${tail ? `: ${tail.slice(0, 300)}` : ""}`));
      }
      resolve({ stdout: opts.binary ? "" : bytes.toString("utf8"), stderr: err, ...(opts.binary ? { bytes } : {}) });
    });
  });
}

export function createNodeMediaIo(): MediaIo {
  return {
    randomHex: (bytes) => randomBytes(bytes).toString("hex"),
    existsSync,
    mkdir: async (path, opts) => {
      await mkdir(path, opts);
    },
    readdir: (path) => readdir(path),
    readFileUtf8: (path) => readFile(path, "utf8"),
    readFileBytes: (path) => readFile(path),
    writeFile: async (path, data, opts) => {
      await writeFile(path, data, opts);
    },
    copyFile: (src, dest) => copyFile(src, dest),
    rename: (from, to) => rename(from, to),
    rm: async (path, opts) => {
      await rm(path, opts);
    },
    statSize: async (path) => (await stat(path)).size,
    pipeToFile: async (source, path, opts) => {
      let bytes = 0;
      const count = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          bytes += chunk.length;
          cb(null, bytes > opts.maxBytes ? undefined : chunk);
        },
      });
      await pipeline(source, count, createWriteStream(path, { mode: opts.mode ?? 0o600 }));
      return { bytes };
    },
    isIP: (host) => {
      const kind = isIP(host);
      return kind === 4 || kind === 6 ? kind : 0;
    },
    runTool,
  };
}
