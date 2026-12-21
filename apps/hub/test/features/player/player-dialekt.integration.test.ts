// Echter Spawn, kein Daemon-Start (Tier A, unter 10 s). BUG-0437 (Issue #1594): die Brücke mit dem
// echten Transport gegen einen Daemon, der Protokoll 3 spricht — die Attrappe mit
// AV_TEST_CLIAMP_PROTO=3. Ohne Mundart meldet die Brücke „running" ohne Fähigkeiten und ohne Zustand.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlayerEvent } from "@ancientvoid/contracts";
import { PlayerBridge, createCliampTransport, defaultPlayerIo } from "../../../src/features/player/index.ts";

const daemon = fileURLToPath(new URL("../../fixtures/cliamp-daemon.mjs", import.meta.url));

describe("Player-Brücke gegen Protokoll 3 (BUG-0437)", () => {
  let dir = "";

  afterEach(async () => {
    delete process.env.AV_TEST_CLIAMP_STATE;
    delete process.env.AV_TEST_CLIAMP_PROTO;
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function daemon3(): Promise<string> {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-bug0437-"));
    process.env.AV_TEST_CLIAMP_STATE = join(dir, "cliamp-state.json");
    process.env.AV_TEST_CLIAMP_PROTO = "3";
    await createCliampTransport(daemon, defaultPlayerIo()).ok(["--daemon"]);
    return dir;
  }

  it("meldet laufend mit Fähigkeiten, Gerät und Zustand — nicht laufend ohne alles", async () => {
    await daemon3();
    const events: PlayerEvent[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: createCliampTransport(daemon, defaultPlayerIo()), dataDir: dir, onEvent: (e) => events.push(e) });
    await bridge.start();
    expect(bridge.status()).toEqual({
      status: "running",
      device: "ok",
      capabilities: ["play", "pause", "stop", "next", "runtime.next", "prev", "runtime.prev", "seek", "seek.absolute", "speed", "volume", "volume.adjust", "device", "queue.list", "runtime.queue.list"],
    });
    expect(await bridge.state()).toMatchObject({ state: "stopped", track: null, total: 0 });
    expect(await bridge.call("queue.list")).toEqual({ ok: true, result: { items: [], offset: 0, total: 0, index: 0, revision: 1 } });
    expect((await bridge.call("play")).ok).toBe(true);
    // Der erste Strom eines frisch gestarteten Daemons: auf einem belasteten Runner dauert der Aufruf seine Zeit.
    await vi.waitFor(() => expect(events[0]?.event).toBe("runtime.state"), { timeout: 5000 });
    bridge.stop();
  });

  it("was cliamp ablehnt, steht im Satz — der Fehler von stderr kommt bis zur Brücke", async () => {
    await daemon3();
    const transport = createCliampTransport(daemon, defaultPlayerIo());
    await transport.json(["remote", "state"]);
    // Nicht über die Brücke (sie gateet „toggle" weg), sondern am Transport: ein Name, den dieser Daemon nicht kennt.
    expect(await transport.json(["remote", "call", "toggle"])).toEqual({
      job: { state: "failed", error: 'unknown_method: unknown method "player.toggle": call capabilities for the list of methods' },
    });
  });
});
