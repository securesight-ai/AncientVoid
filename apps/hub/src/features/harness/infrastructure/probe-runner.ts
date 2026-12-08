import { spawn } from "node:child_process";
import { spawnArgv } from "@ancientvoid/contracts";
import type { ProbeRun, ProbeRunner } from "../application/inventory.ts";

/**
 * EPIC-P106 T106.44: der Laufzeit-Haelfter der Sonde — er ruft die CLI wirklich auf.
 * Er haelt in infrastructure, weil er Prozess-I/O macht; die Auswertung (Katalog,
 * Versionswort, Notiz) bleibt in application/inventory.ts.
 */
export function spawnProbeRunner(timeoutMs = 3000): ProbeRunner {
  return {
    run(command, args) {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (result: ProbeRun) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        };
        const start = spawnArgv(command, args);
        const child = spawn(start.file, start.args, { stdio: ["ignore", "pipe", "pipe"], ...(start.shell ? { shell: true } : {}) });
        let output = "";
        const take = (chunk: Buffer) => {
          if (output.length < 512) output += chunk.toString("utf8");
        };
        child.stdout.on("data", take);
        child.stderr.on("data", take);
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          finish({ code: null, output: "" });
        }, timeoutMs);
        child.on("error", (err: NodeJS.ErrnoException) => {
          finish({ code: err.code === "ENOENT" ? 127 : 1, output: "", missing: err.code === "ENOENT" });
        });
        child.on("close", (code) => finish({ code, output }));
      });
    },
  };
}
