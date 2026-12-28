/**
 * EPIC-P112 T112.22 — hier und nur hier sprechen Automations mit
 * node:fs, node:crypto und node:child_process.
 */
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import type { AutomationsIo } from "../application/ports.ts";

export function createNodeAutomationsIo(): AutomationsIo {
  return {
    existsSync,
    rmSync,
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
    byteLength: (text) => Buffer.byteLength(text),
    readFileUtf8: (path) => readFile(path, "utf8"),
    readdir: (path) => readdir(path),
    stat: async (path) => {
      try {
        const info = await stat(path);
        return { isFile: () => info.isFile(), mode: info.mode };
      } catch {
        return null;
      }
    },
    probePath: async (path) => {
      try {
        await lstat(path);
        return "exists";
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR" || code === "ENAMETOOLONG") return "missing";
        return "fatal";
      }
    },
    realpath: (path) => realpath(path),
    sha256Hex: (content) => createHash("sha256").update(content).digest("hex"),
    randomUUID: () => randomUUID(),
    runArgv: (argv, cwd, deadlineMs, signal) =>
      new Promise((resolve) => {
        const child = spawn(argv[0]!, argv.slice(1), { cwd, detached: true, stdio: "ignore", signal });
        let done = false;
        const kill = () => {
          try {
            if (child.pid) process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        };
        const finish = (code: number | "timeout" | "spawn_error") => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          signal.removeEventListener("abort", kill);
          resolve(code);
        };
        const timer = setTimeout(() => {
          kill();
          finish("timeout");
        }, deadlineMs);
        signal.addEventListener("abort", kill, { once: true });
        child.once("error", () => finish("spawn_error"));
        child.once("close", (code) => finish(code ?? -1));
      }),
  };
}
