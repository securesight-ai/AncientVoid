/**
 * EPIC-P112 T112.32 — hier und nur hier spricht terminal mit
 * node:child_process, node:crypto und node:fs.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, constants, readFileSync } from "node:fs";
import { readFile, readlink } from "node:fs/promises";
import type { TerminalChild, TerminalIo, TerminalPipe, TerminalSpawnPipedOpts } from "../application/ports.ts";

function asPipe(stream: unknown): TerminalPipe | null {
  if (!stream || typeof (stream as { on?: unknown }).on !== "function") return null;
  return stream as TerminalPipe;
}

function wrapChild(child: ChildProcessWithoutNullStreams): TerminalChild {
  return {
    get pid() {
      return child.pid;
    },
    get exitCode() {
      return child.exitCode;
    },
    get killed() {
      return child.killed;
    },
    stdin: child.stdin,
    stdout: child.stdout as unknown as TerminalPipe,
    stderr: child.stderr as unknown as TerminalPipe,
    stdio: child.stdio.map((s) => asPipe(s)),
    on(event, cb) {
      if (event === "error") child.on("error", cb);
      else child.on("close", cb);
    },
    kill(signal) {
      return child.kill(signal as NodeJS.Signals | undefined);
    },
  };
}

export function createNodeTerminalIo(): TerminalIo {
  return {
    isExecutable(path) {
      try {
        accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
    readFileUtf8Sync: (path) => readFileSync(path, "utf8"),
    readFileUtf8: (path) => readFile(path, "utf8"),
    readlink: (path) => readlink(path),
    spawnPiped(command, args, opts: TerminalSpawnPipedOpts = {}) {
      const stdio = opts.extraPipe
        ? (["pipe", "pipe", "pipe", "pipe"] as const)
        : (["pipe", "pipe", "pipe"] as const);
      const child = spawn(command, [...args], {
        env: opts.env,
        stdio: [...stdio],
      }) as ChildProcessWithoutNullStreams;
      return wrapChild(child);
    },
    run(command, args, opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 2_000;
      return new Promise((resolve) => {
        const child = spawn(command, [...args], { stdio: "ignore" });
        child.on("error", () => resolve(false));
        child.on("close", (code) => resolve(code === 0));
        const kill = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        kill.unref();
      });
    },
    randomUUID,
  };
}
