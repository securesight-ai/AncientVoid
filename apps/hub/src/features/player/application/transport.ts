import { spawnArgv } from "@ancientvoid/contracts";
import type { CliampTransport, PlayerIo } from "./ports.ts";
import { mitCliampDialekt } from "./dialekt.ts";

/**
 * EPIC-P104 (ADR-0147): der Transport der cliamp-Brücke. Der/cliamp-Daemon ist eine
 * externe, versionierte Abhängigkeit — die Brücke sieht nur diese Schnittstelle,
 * im Test eine Attrappe, im Leben den Prozess. Kein Shell, nur argv (spawnArgv,
 * BUG-0179); longlaufende Ndjson-Pumpen laufen als beobachtete Kinder.
 * EPIC-P112 T112.27: Spawn hinter PlayerIo (kein node:child_process in application).
 * BUG-0437 (Issue #1594): cliamp 3 spricht Protokoll 3 — der Transport antwortet der Brücke
 * weiter in der Gestalt von 2.4.1 und übersetzt dazwischen (`mitCliampDialekt`).
 */
export type { CliampTransport } from "./ports.ts";

const DEFAULT_TIMEOUT_MS = 10_000;

export function createCliampTransport(command: string, io: PlayerIo): CliampTransport {
  return mitCliampDialekt({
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
  });
}
