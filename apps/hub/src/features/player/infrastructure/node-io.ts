/**
 * EPIC-P112 T112.27 — hier und nur hier spricht player mit
 * node:fs/promises und node:child_process.
 */
import { spawn } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import type { PlayerIo, PlayerProcessResult } from "../application/ports.ts";

const DEFAULT_TIMEOUT_MS = 10_000;

function runProcess(
  file: string,
  args: readonly string[],
  opts: { stdin?: string; timeoutMs?: number } = {},
): Promise<PlayerProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, [...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`cliamp-Aufruf zu langsam: ${args.join(" ")}`));
    }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
    if (opts.stdin !== undefined) child.stdin.end(opts.stdin);
  });
}

function streamProcess(
  file: string,
  args: readonly string[],
  onLine: (line: string) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], { stdio: ["ignore", "pipe", "pipe"] });
    let buffer = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const nl = buffer.indexOf("\n");
        if (nl < 0) break;
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) onLine(line);
      }
    });
    child.once("error", () => resolve());
    child.once("exit", () => resolve());
    signal.addEventListener("abort", () => child.kill("SIGTERM"), { once: true });
  });
}

/** BUG-0429: der Daemon überlebt den Hub wie die Worker (`keepWorkers`) — ohne Pipe, ohne eigenes Handle. */
function startProcess(file: string, args: readonly string[], onExit: (code: number | null) => void): void {
  const child = spawn(file, [...args], { stdio: "ignore" });
  // Spawn-Fehler (nicht installiert) und Ende können beide kommen — gemeldet wird einmal.
  let reported = false;
  const report = (code: number | null) => {
    if (reported) return;
    reported = true;
    onExit(code);
  };
  child.once("error", () => report(null));
  child.once("exit", (code) => report(code));
  child.unref();
}

export function createNodePlayerIo(): PlayerIo {
  return {
    readFileUtf8: (path) => readFile(path, "utf8"),
    appendFile: async (path, data) => {
      await appendFile(path, data);
    },
    runProcess,
    streamProcess,
    startProcess,
  };
}
