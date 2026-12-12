import { readFileSync, openSync, closeSync } from "node:fs";
import { execFile, spawn } from "node:child_process";
import { DEVICE_OWNERSHIP_ENV } from "@ancientvoid/contracts";
import type { DeviceExec } from "../application/ports.ts";

const MAX_BUFFER = 16 * 1024 * 1024;

/** Node-Umsetzung von DeviceExec — Prozessstart, Ownership-Probe, Signale. */
export class NodeDeviceExec implements DeviceExec {
  run(argv: string[], opts: { timeoutMs: number; env?: Record<string, string>; stdin?: string }): Promise<{ code: number; stdout: Buffer; stderr: string }> {
    return new Promise((resolve) => {
      const child = execFile(argv[0]!, argv.slice(1), { timeout: opts.timeoutMs, maxBuffer: MAX_BUFFER, encoding: "buffer", env: { ...process.env, ...opts.env } }, (err, stdout, stderr) => {
        const code = err && typeof (err as unknown as NodeJS.ErrnoException & { code?: number }).code === "number" ? ((err as unknown as { code: number }).code) : err ? 1 : 0;
        resolve({ code, stdout: stdout ?? Buffer.alloc(0), stderr: (stderr ?? Buffer.alloc(0)).toString("utf8") });
      });
      // avdmanager/sdkmanager fragen nach (Lizenzen, Hardware-Profil) — Antwort über stdin, kein Shell-String.
      if (opts.stdin !== undefined) {
        child.stdin?.write(opts.stdin);
        child.stdin?.end();
      }
    });
  }
  spawnDetached(argv: string[], opts: { env: Record<string, string>; logFile: string }): { pid: number } {
    const out = openSync(opts.logFile, "a");
    try {
      const child = spawn(argv[0]!, argv.slice(1), { env: { ...process.env, ...opts.env }, detached: true, stdio: ["ignore", out, out] });
      child.unref();
      if (child.pid === undefined) throw new Error("Prozessstart fehlgeschlagen");
      return { pid: child.pid };
    } finally {
      closeSync(out);
    }
  }
  async ownedAlive(pid: number, marker: string): Promise<boolean> {
    let env: Buffer | null;
    try {
      env = readFileSync(`/proc/${pid}/environ`);
    } catch {
      env = null;
    }
    return Boolean(env && env.includes(Buffer.from(`${DEVICE_OWNERSHIP_ENV}=${marker}\0`)));
  }
  async kill(pid: number, signal: "SIGTERM" | "SIGKILL"): Promise<void> {
    try {
      process.kill(pid, signal);
    } catch {
      // bereits beendet — Zielzustand erreicht
    }
  }
  async exited(pid: number): Promise<boolean> {
    try {
      process.kill(pid, 0);
      return false;
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === "ESRCH";
    }
  }
}
