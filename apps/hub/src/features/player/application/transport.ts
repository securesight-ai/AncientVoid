import { spawnArgv } from "@ancientvoid/contracts";
import type { PlayerIo } from "./ports.ts";

/**
 * EPIC-P104 (ADR-0147): der Transport der cliamp-Brücke. Der/cliamp-Daemon ist eine
 * externe, versionierte Abhängigkeit — die Brücke sieht nur diese Schnittstelle,
 * im Test eine Attrappe, im Leben den Prozess. Kein Shell, nur argv (spawnArgv,
 * BUG-0179); longlaufende Ndjson-Pumpen laufen als beobachtete Kinder.
 * EPIC-P112 T112.27: Spawn hinter PlayerIo (kein node:child_process in application).
 */
export interface CliampTransport {
  /** Einmaliger Aufruf, antwortet mit parsbarem json (remote state|capabilities|call). */
  json(args: string[], opts?: { timeoutMs?: number; stdin?: string }): Promise<unknown>;
  /** Einmaliger Aufruf, dessen Erfolg am Exit-Code hängt und dessen Stdtext Text ist (open, --daemon, device list). */
  ok(args: string[], opts?: { timeoutMs?: number }): Promise<void>;
  /** Einmaliger Aufruf, der Text auf stdout liefert und am Exit-Code hängt (device list — der remote-call-Zweig ist ein Setter, kein List). */
  text(args: string[], opts?: { timeoutMs?: number }): Promise<string>;
  /** Longlaufender Ndjson-Strom; löst aus, wenn das Kind endet (Supervisor-Pfad). */
  stream(args: string[], onLine: (line: string) => void, signal: AbortSignal): Promise<void>;
  /**
   * BUG-0429 (Issue #1551): startet `--daemon` als langlaufenden Prozess. `--daemon` ist der Daemon
   * selbst („run headless, serving IPC") und beendet sich nicht — `ok()` wartete auf seinen Exit und
   * erschlug ihn nach der Frist. `onExit` meldet das Ende (`null`: nicht gestartet).
   */
  startDaemon(onExit: (code: number | null) => void): void;
}

const DEFAULT_TIMEOUT_MS = 10_000;

export function createCliampTransport(command: string, io: PlayerIo): CliampTransport {
  return {
    async json(args, opts) {
      const argv = spawnArgv(command, args);
      const res = await io.runProcess(argv.file, argv.args, {
        ...(opts?.stdin !== undefined ? { stdin: opts.stdin } : {}),
        timeoutMs: opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
      return JSON.parse(res.stdout) as unknown;
    },
    async ok(args, opts) {
      const argv = spawnArgv(command, args);
      const res = await io.runProcess(argv.file, argv.args, { timeoutMs: opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS });
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
    },
    async text(args, opts) {
      const argv = spawnArgv(command, args);
      const res = await io.runProcess(argv.file, argv.args, { timeoutMs: opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS });
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
      return res.stdout;
    },
    stream(args, onLine, signal) {
      const argv = spawnArgv(command, args);
      return io.streamProcess(argv.file, argv.args, onLine, signal);
    },
    startDaemon(onExit) {
      const argv = spawnArgv(command, ["--daemon"]);
      io.startProcess(argv.file, argv.args, onExit);
    },
  };
}
