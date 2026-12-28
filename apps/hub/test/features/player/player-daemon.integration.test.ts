// Tier B (echter Spawn + Attrappen-Daemon). EPIC-P104 AC-P104-1: Daemon-KILL —
// der Hub startet einmal mit Backoff neu und baut den Zustand aus `remote state`
// neu auf; scheitert auch der zweite Versuch, bleibt der Player sichtbar
// „nicht verfügbar", und kein Ereignis geht still verloren (PM104-1, K7).
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlayerEvent } from "@ancientvoid/contracts";
import { PlayerBridge, createCliampTransport, defaultPlayerIo } from "../../../src/features/player/index.ts";

const daemon = fileURLToPath(new URL("../../fixtures/cliamp-daemon.mjs", import.meta.url));

describe("player bridge daemon supervision (AC-P104-1)", () => {
  let dir = "";
  let stateFile = "";
  /** pid des Vordergrund-Attrappendaemons (BUG-0429) — der überlebt `bridge.stop()`, also räumen wir ihn ab. */
  let foregroundPid = 0;

  afterEach(async () => {
    delete process.env.AV_TEST_CLIAMP_STATE;
    delete process.env.AV_TEST_CLIAMP_FOREGROUND;
    delete process.env.AV_TEST_CLIAMP_DAEMON_MELDUNG;
    if (foregroundPid) {
      try {
        process.kill(foregroundPid, "SIGKILL");
      } catch {
        /* schon beendet */
      }
      foregroundPid = 0;
    }
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("Daemon-KILL: ein Neustart mit Backoff, Zustand aus remote state, kein Event verloren", async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-p104-kill-"));
    stateFile = join(dir, "cliamp-state.json");
    process.env.AV_TEST_CLIAMP_STATE = stateFile;
    const transport = createCliampTransport(daemon, defaultPlayerIo());
    await transport.ok(["--daemon"]); // der Daemon lebt sauber auf, bevor der KILL beginnt
    const events: PlayerEvent[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport, dataDir: dir, restartDelayMs: 100, onEvent: (e) => events.push(e) });
    await bridge.start();
    expect(bridge.status().status).toBe("running");
    await vi.waitFor(() => expect(events.length).toBe(1)); // die erste Pumpe lebt, bevor wir sie töten
    // KILL: der Attrappen-Daemon gilt als tot, wenn sein Zustandsdatei fehlt.
    await rm(stateFile);
    await vi.waitFor(() => expect(bridge.status().status).toBe("running"), { timeout: 8000 });
    // Der Neustart-pfad hat stattgefunden: die neue Pumpe meldet sich wieder —
    // das Ereignis nach dem Restart ist ein Retained, keines ging still verloren.
    await vi.waitFor(() => expect(events.filter((e) => e.retained).length).toBe(2), { timeout: 8000 });
    bridge.stop();
  });

  it("zweiter Fehlversuch bleibt sichtbar (fail loud), kein Endlos-Neustart", async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-p104-dead-"));
    stateFile = join(dir, "cliamp-state.json");
    process.env.AV_TEST_CLIAMP_STATE = stateFile;
    await writeFile(join(dir, "daemonFails"), "x");
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: createCliampTransport(daemon, defaultPlayerIo()), dataDir: dir, restartDelayMs: 100 });
    await bridge.start();
    expect(bridge.status().status).toBe("unavailable");
    expect(bridge.status().detail).toBeTruthy();
    bridge.stop();
  });

  // BUG-0429 (Issue #1551): `cliamp --daemon` ist der Daemon selbst und beendet sich nicht (cliamp 2.4.1:
  // „run headless, serving IPC"). Die Brücke darf nicht auf seinen Exit warten — sonst greift nach 10 s
  // die Frist und killt den laufenden Daemon. Die Attrappe bleibt hier wie das echte cliamp im Vordergrund.
  it("BUG-0429: `--daemon` bleibt im Vordergrund — die Brücke wartet auf die Antwort, nicht auf den Exit", async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-bug0429-"));
    stateFile = join(dir, "cliamp-state.json");
    process.env.AV_TEST_CLIAMP_STATE = stateFile;
    process.env.AV_TEST_CLIAMP_FOREGROUND = "1";
    const warnings: string[] = [];
    const bridge = new PlayerBridge({
      io: defaultPlayerIo(),
      transport: createCliampTransport(daemon, defaultPlayerIo()),
      dataDir: dir,
      restartDelayMs: 100,
      log: (level, msg) => {
        if (level === "warn") warnings.push(msg);
      },
    });
    await bridge.start();
    expect(bridge.status().status).toBe("running");
    // Der Daemon lebt noch: die Brücke hat ihn nicht als „zu langsam“ erschlagen. (Der Status allein
    // beweist das nicht — in der Attrappe ist „erreichbar“ eine Datei, die ein Kill nicht entfernt.)
    const { pid } = JSON.parse(await readFile(stateFile, "utf8")) as { pid: number };
    expect(pid).toBeGreaterThan(0);
    expect(() => process.kill(pid, 0)).not.toThrow();
    foregroundPid = pid;
    expect(warnings).toEqual([]);
    bridge.stop();
  }, 30_000);

  // BUG-0438 (Issue #1595): Nach einem cliamp-Update läuft der alte Daemon weiter; `cliamp --daemon` antwortet
  // „cliamp is already running (socket …)“ und endet mit Exit 1. Der Start warf die Meldung weg (BUG-0429: stdio
  // lose) — das Journal sagte nur „Prozess endete mit Exit 1“, und der Status nannte keinen Grund.
  it("BUG-0438: endet der Daemon-Start sofort mit einer Meldung, steht sie in der Warnung und im Status", async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-bug0438-"));
    stateFile = join(dir, "cliamp-state.json");
    process.env.AV_TEST_CLIAMP_STATE = stateFile;
    const meldung = "cliamp is already running (socket /home/attrappe/.config/cliamp/cliamp.sock)";
    process.env.AV_TEST_CLIAMP_DAEMON_MELDUNG = meldung;
    const warnings: string[] = [];
    const bridge = new PlayerBridge({
      io: defaultPlayerIo(),
      transport: createCliampTransport(daemon, defaultPlayerIo()),
      dataDir: dir,
      restartDelayMs: 10,
      daemonWaitMs: 3000,
      log: (level, msg) => {
        if (level === "warn") warnings.push(msg);
      },
    });
    await bridge.start();
    expect(bridge.status().status).toBe("unavailable");
    expect(bridge.status().detail).toContain(meldung);
    // Der Exit allein sagt nicht, warum — die Meldung des Daemons steht im Satz, und was `remote state` antwortet.
    expect(warnings[0]).toBe(`cliamp-Neustart (Daemon) fehlgeschlagen (Erstzustand): Prozess endete mit Exit 1 — ${meldung}; remote state: connect: daemon socket nicht erreichbar`);
    // Die Pumpe endet sofort (kein Socket) und versucht es einmal mehr — mit derselben Meldung.
    await vi.waitFor(() => expect(warnings.filter((w) => w.includes(meldung))).toHaveLength(2), { timeout: 8000 });
    bridge.stop();
  }, 30_000);
});
