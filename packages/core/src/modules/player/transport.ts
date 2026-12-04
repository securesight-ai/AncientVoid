import { spawn } from "node:child_process";
import { spawnArgv } from "@ancientvoid/contracts";

/**
 * EPIC-P104 (ADR-0147): der Transport der cliamp-Brücke. Der/cliamp-Daemon ist eine
 * externe, versionierte Abhängigkeit — die Brücke sieht nur diese Schnittstelle,
 * im Test eine Attrappe, im Leben den Prozess. Kein Shell, nur argv (spawnArgv,
 * BUG-0179); longlaufende Ndjson-Pumpen laufen als beobachtete Kinder.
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
}

const DEFAULT_TIMEOUT_MS = 10_000;

function run(argv: { file: string; args: string[] }, stdin?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(argv.file, argv.args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`cliamp-Aufruf zu langsam: ${argv.args.join(" ")}`));
    }, DEFAULT_TIMEOUT_MS);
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
    if (stdin !== undefined) child.stdin.end(stdin);
  });
}

export function createCliampTransport(command: string): CliampTransport {
  return {
    async json(args, opts) {
      const res = await run(spawnArgv(command, args), opts?.stdin);
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
      return JSON.parse(res.stdout) as unknown;
    },
    async ok(args) {
      const res = await run(spawnArgv(command, args));
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
    },
    async text(args) {
      const res = await run(spawnArgv(command, args));
      if (res.code !== 0) throw new Error((res.stderr || res.stdout).trim().slice(0, 300) || `cliamp exit ${res.code}`);
      return res.stdout;
    },
    stream(args, onLine, signal) {
      return new Promise((resolve) => {
        const child = spawn(spawnArgv(command, args).file, spawnArgv(command, args).args, { stdio: ["ignore", "pipe", "pipe"] });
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
    },
  };
}
