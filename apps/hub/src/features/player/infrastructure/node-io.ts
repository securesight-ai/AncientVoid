/**
 * EPIC-P112 T112.27 — hier und nur hier spricht player mit
 * node:fs, node:fs/promises und node:child_process.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync, unlinkSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

/**
 * BUG-0429: der Daemon überlebt den Hub wie die Worker (`keepWorkers`) — ohne Pipe, ohne eigenes Handle.
 * BUG-0438 (Issue #1595): was er beim Start sagt („cliamp is already running“, Exit 1), ging verloren —
 * stderr war verworfen. Jetzt zeigt stderr in eine Datei, deren Name sofort wieder gelöscht wird: kein
 * Rohr zum Hub (der Daemon überlebt den Hub und stirbt nicht am EPIPE), kein Pfad, der liegen bleibt,
 * und doch liest der Hub den letzten Rest, wenn der Prozess endet.
 */
function startProcess(file: string, args: readonly string[], onExit: (code: number | null, ausgabe: string) => void): void {
  const stderr = stderrAblage();
  const child = spawn(file, [...args], { stdio: ["ignore", "ignore", stderr?.fd ?? "ignore"] });
  // Spawn-Fehler (nicht installiert) und Ende können beide kommen — gemeldet wird einmal.
  let reported = false;
  const report = (code: number | null) => {
    if (reported) return;
    reported = true;
    onExit(code, stderr?.lesen() ?? "");
    stderr?.schliessen();
  };
  child.once("error", () => report(null));
  child.once("exit", (code) => report(code));
  child.unref();
}

/** Höchstens so viel vom Ende von stderr liest der Hub — die Meldung des Daemons steht in der letzten Zeile. */
const STDERR_REST = 4096;

/**
 * Eine offen gehaltene Datei als stderr des Daemons — oder `null`, wenn es keinen Ablageplatz gibt (dann wie
 * zuvor: verworfen). Gelesen wird nur mit fester Position: das Kind schreibt über dieselbe Dateiöffnung.
 */
function stderrAblage(): { fd: number; lesen: () => string; schliessen: () => void } | null {
  const pfad = join(tmpdir(), `ancientvoid-cliamp-${process.pid}-${randomUUID()}.log`);
  try {
    const fd = openSync(pfad, "a+", 0o600);
    unlinkLos(pfad);
    return {
      fd,
      lesen: () => {
        const größe = fstatSync(fd).size;
        const rest = Buffer.alloc(Math.min(größe, STDERR_REST));
        readSync(fd, rest, 0, rest.length, größe - rest.length);
        return rest.toString("utf8");
      },
      schliessen: () => {
        closeSync(fd);
        unlinkLos(pfad);
      },
    };
  } catch {
    return null;
  }
}

function unlinkLos(pfad: string): void {
  try {
    unlinkSync(pfad);
  } catch {
    /* schon weg — oder Windows hält den Namen bis zum Schließen; der zweite Versuch kommt dann */
  }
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
