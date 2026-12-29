import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { closeSync, constants, openSync } from "node:fs";
import { TmuxRunner, TMUX_PREFIX } from "../src/tmux.ts";
import { offsetPath, stdinPath } from "../src/tmux-io.ts";
import { hasTmux, tmux0 } from "./tmux.support.ts";

const itTmux = hasTmux ? it : it.skip;

/**
 * BUG-0487: jeder tmux-Aufruf sperrt den Hub für die Dauer seines spawn (1 ms bei 50 MB RSS,
 * 210 ms bei 3 GB). Vorher fragte jeder Worker alle 200 ms selbst nach seinem Pane — zehn
 * übernommene Worker blockierten den Hub, der Start stand minutenlang still. Jetzt meldet der
 * Wrapper das Ende im Log, und ein gemeinsamer Lauf prüft alle Panes.
 */
describe("Ende eines tmux-Workers (BUG-0487)", () => {
  let dir: string;
  let runner: TmuxRunner;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-tmux-ende-"));
    runner = new TmuxRunner(join(dir, "logs"));
  });
  afterAll(async () => {
    await runner.reapOrphans([]).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  });

  // Echte Wartezeit: gezählt wird, wie oft der Runner in einer Spanne echte tmux-Clients startet.
  itTmux("zehn laufende Worker kosten zusammen höchstens einen tmux-Aufruf alle zwei Sekunden", async () => {
    const bin = await mkdtemp(join(dir, "zaehler-"));
    const aufrufe = join(bin, "aufrufe");
    await writeFile(join(bin, "tmux"), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${aufrufe}'\nexec '${execFileSync("sh", ["-c", "command -v tmux"]).toString().trim()}' "$@"\n`, { mode: 0o755 });
    const vorher = process.env.PATH;
    const schwarm = new TmuxRunner(join(dir, "logs"));
    try {
      for (let i = 0; i < 10; i++) await schwarm.spawn({ name: `test-schwarm-${i}`, cwd: dir, cmd: ["bash", "-c", "sleep 30"] });
      process.env.PATH = `${bin}:${vorher}`;
      await new Promise((r) => setTimeout(r, 2600));
      const zaehlung = (await readFile(aufrufe, "utf8")).split("\n").filter(Boolean);
      const abfragen = zaehlung.filter((a) => a === "display-message").length;
      expect(abfragen).toBeLessThan(10); // vor dem Fix: 13 je Worker und Spanne
      // Lebendigkeit wird weiterhin geprüft — ein gemeinsamer Lauf, keiner je Worker.
      expect(zaehlung).toContain("list-panes");
      expect(zaehlung.filter((a) => a === "list-panes").length).toBeLessThanOrEqual(2);
    } finally {
      process.env.PATH = vorher;
      await schwarm.reapOrphans([]).catch(() => undefined);
      await rm(bin, { recursive: true, force: true });
    }
  });

  // Echte Wartezeit: die Bestätigung einer Marke dauert bis 1,2 s — erst danach steht fest, dass
  // der Worker nicht fälschlich beendet wurde.
  itTmux("eine Marke, die ein Agent nur ausgibt, beendet seinen laufenden Worker nicht", async () => {
    const proc = await runner.spawn({ name: "test-falsche-marke", cwd: dir, cmd: ["bash", "-c", "echo 'Text __ANCIENTVOID_EXIT__0'; sleep 30"] });
    let exited = false;
    proc.onExit(() => (exited = true));
    try {
      await new Promise((r) => setTimeout(r, 1800));
      expect(exited).toBe(false);
      expect((await runner.list()).some((w) => w.name === "test-falsche-marke")).toBe(true);
    } finally {
      await proc.kill("SIGKILL");
      await proc.exited();
    }
  });

  itTmux("ein Worker, der starb, während der Hub weg war, meldet beim Übernehmen Code und Ende", async () => {
    const name = `${TMUX_PREFIX}44444444-huelle`;
    const log = join(dir, "logs", "huelle.log");
    // Der alte Hub hatte bis vor die Marke gelesen; der Worker endete danach, die Pane blieb als Hülle.
    await writeFile(log, "fertig\n__ANCIENTVOID_EXIT__9\n");
    await writeFile(offsetPath(log), "7");
    try {
      await tmux0(["new-session", "-d", "-s", name, "-c", dir, "sleep", "30"]);
      for (const [key, value] of [
        ["@ancientvoid_owner", runner.owner],
        ["@ancientvoid_session", "44444444-huelle"],
        ["@ancientvoid_log", log],
        ["remain-on-exit", "on"],
      ] as const)
        await tmux0(["set-option", "-t", name, key, value]);
      await tmux0(["respawn-pane", "-k", "-t", name, "-c", dir, "sh", "-c", "sleep 0.2"]);
      await new Promise((r) => setTimeout(r, 600));

      const restart = new TmuxRunner(join(dir, "logs"));
      const adopted = await restart.adopt("44444444-huelle");
      expect(adopted).not.toBeNull();
      const nachgezogen: string[] = [];
      adopted!.onStdout((c) => nachgezogen.push(...c.split("\n").filter(Boolean)));
      const { code } = await Promise.race([adopted!.exited(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("kein Ende gemeldet")), 3000))]);
      expect(code).toBe(9);
      expect(nachgezogen).toEqual([]);
    } finally {
      await tmux0(["kill-session", "-t", name]).catch(() => undefined);
    }
  });

  // Vier sind die Größe des libuv-Threadpools: blockiert jedes Öffnen eines verwaisten FIFOs einen
  // Thread, steht danach jeder Dateizugriff des Hubs — und damit sein Start.
  itTmux("vier gestorbene Pipe-Worker zu übernehmen blockiert keinen Dateizugriff", async () => {
    const ids = [1, 2, 3, 4].map((n) => `5555555${n}-pipe`);
    const fifos: string[] = [];
    const restart = new TmuxRunner(join(dir, "logs"));
    let frei = false;
    try {
      for (const id of ids) {
        const name = `${TMUX_PREFIX}${id}`;
        const log = join(dir, "logs", `${id}.log`);
        await writeFile(log, "");
        execFileSync("mkfifo", ["-m", "600", stdinPath(log)]);
        fifos.push(stdinPath(log));
        await tmux0(["new-session", "-d", "-s", name, "-c", dir, "sleep", "30"]);
        for (const [key, value] of [
          ["@ancientvoid_owner", restart.owner],
          ["@ancientvoid_session", id],
          ["@ancientvoid_log", log],
          ["remain-on-exit", "on"],
        ] as const)
          await tmux0(["set-option", "-t", name, key, value]);
        await tmux0(["respawn-pane", "-k", "-t", name, "-c", dir, "true"]);
      }
      const uebernahme = (async () => {
        for (const id of ids) await restart.adopt(id);
        await readFile(join(dir, "logs", `${ids[0]}.log`), "utf8");
        frei = true;
      })();
      await Promise.race([uebernahme, new Promise((r) => setTimeout(r, 3000))]);
      expect(frei).toBe(true);
    } finally {
      // Hängende Öffner lösen (synchron, ohne Threadpool), sonst endet der Testlauf nicht.
      for (const fifo of fifos) closeSync(openSync(fifo, constants.O_RDONLY | constants.O_NONBLOCK));
      for (const id of ids) await tmux0(["kill-session", "-t", `${TMUX_PREFIX}${id}`]);
    }
  });
});
