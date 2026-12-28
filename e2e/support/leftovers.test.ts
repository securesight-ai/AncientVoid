import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { killLeftovers } from "./leftovers.ts";

describe.skipIf(process.platform !== "linux")("Reste eines Test-Hubs (BUG-0494)", () => {
  it("beendet, was im Temp-Ordner arbeitet, und lässt Nachbarordner in Ruhe", async () => {
    const eltern = mkdtempSync(join(tmpdir(), "av-reste-"));
    const root = join(eltern, "hub");
    const nachbar = join(eltern, "hub-nachbar");
    mkdirSync(join(root, "projects"), { recursive: true });
    mkdirSync(nachbar);
    const starte = (cwd: string) => spawn(process.execPath, ["-e", "setInterval(()=>{}, 1e9)"], { cwd, detached: true, stdio: "ignore" });
    const rest = starte(join(root, "projects"));
    const fremd = starte(nachbar);
    const ende = new Promise<NodeJS.Signals | null>((resolve) => rest.once("exit", (_code, signal) => resolve(signal)));
    try {
      await Promise.all([rest, fremd].map((child) => new Promise((resolve) => child.once("spawn", resolve))));
      // Der Arbeitsordner darf schon gelöscht sein — so sah der echte Fund aus.
      rmSync(join(root, "projects"), { recursive: true });

      expect(killLeftovers(root).map((leftover) => leftover.pid)).toEqual([rest.pid]);
      expect(await ende).toBe("SIGKILL");
      expect(fremd.exitCode).toBeNull();
    } finally {
      rest.kill("SIGKILL");
      fremd.kill("SIGKILL");
      rmSync(eltern, { recursive: true, force: true });
    }
  });
});
