// Tier B (echter Spawn + Attrappen-Daemon). EPIC-P104 AC-P104-1: Daemon-KILL —
// der Hub startet einmal mit Backoff neu und baut den Zustand aus `remote state`
// neu auf; scheitert auch der zweite Versuch, bleibt der Player sichtbar
// „nicht verfügbar", und kein Ereignis geht still verloren (PM104-1, K7).
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlayerEvent } from "@ancientvoid/contracts";
import { PlayerBridge, createCliampTransport, defaultPlayerIo } from "../../../src/features/player/index.ts";

const daemon = fileURLToPath(new URL("../../fixtures/cliamp-daemon.mjs", import.meta.url));

describe("player bridge daemon supervision (AC-P104-1)", () => {
  let dir = "";
  let stateFile = "";

  afterEach(async () => {
    delete process.env.AV_TEST_CLIAMP_STATE;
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
});
