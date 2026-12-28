// Tier A. BUG-0437 (Issue #1594): die Spieler-Brücke spricht weiter die Namen von cliamp 2.4.1
// (Contract PLAYER_CONTROL_OPS) — der Mundart-Transport übersetzt sie in Protokoll 3. Die
// Antworten der Attrappen sind echte Aufnahmen von cliamp 3.1.0 (fixtures/cliamp-v3).
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLAYER_CONTROL_OPS, type PlayerEvent } from "@ancientvoid/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { PlayerBridge, type CliampTransport, defaultPlayerIo, mitCliampDialekt } from "../../../src/features/player/index.ts";

type Json = Record<string, unknown>;

const aufnahme = (name: string): string => readFileSync(new URL(`../../fixtures/cliamp-v3/${name}`, import.meta.url), "utf8");
const faehigkeiten = JSON.parse(aufnahme("capabilities.json")) as { protocol: number; methods: { name: string }[] };
const methoden = new Set(faehigkeiten.methods.map((m) => m.name));
const gestoppt = JSON.parse(aufnahme("state-stopped.json")) as Json;
const warteschlange = JSON.parse(aufnahme("queue-list.json")) as Json;
const ereignisse = aufnahme("events.ndjson").split("\n").filter(Boolean);
const fehlerUngueltig = aufnahme("error-invalid-params.json").trim();
const fehlerUnbekannt = aufnahme("error-unknown-method.json").trim();
const NICHT_UNTER_WEGS = "cliamp is not running (no socket at /home/<user>/.config/cliamp/cliamp.sock)";

/** Was `cliamp remote` in 3.1.0 tut: Ergebnis ohne Hülle, Fehler als JSON auf stderr mit Exit 1, kein `--wait`. */
function ruf3(args: string[]): unknown {
  if (args.includes("--wait")) throw new Error("flag provided but not defined: -wait");
  const methode = args[2] ?? "";
  if (methode === "toggle") throw new Error(fehlerUnbekannt);
  if (!methoden.has(methode)) throw new Error(`{"code":"unknown_method","message":"unknown method ${JSON.stringify(methode)}: call capabilities for the list of methods"}`);
  const params = args.includes("--params") ? (JSON.parse(args[args.indexOf("--params") + 1]!) as Json) : {};
  if (methode === "player.volume" && typeof params.db !== "number" && typeof params.delta !== "number") throw new Error(fehlerUngueltig);
  return methode === "queue.list" ? warteschlange : { state: gestoppt };
}

/** Ein Daemon, der je nach Stand in Protokoll 2 (cliamp 2.4.1) oder 3 (3.1.0) antwortet. */
class DaemonTransport implements CliampTransport {
  protokoll: 2 | 3 = 3;
  tot = false;
  zustand3: Json = gestoppt;
  readonly jsonAufrufe: string[][] = [];
  readonly okAufrufe: { args: string[]; opts: { timeoutMs?: number } | undefined }[] = [];
  readonly stromThemen: string[][] = [];
  readonly antwort2 = { version: 2, id: "cliamp", ok: true, snapshot: { state: "stopped", track: { title: "attrappe" } } };
  private lineCb: ((line: string) => void) | null = null;

  async json(args: string[], _opts?: { timeoutMs?: number; stdin?: string }): Promise<unknown> {
    this.jsonAufrufe.push(args);
    if (this.tot) throw new Error(NICHT_UNTER_WEGS);
    if (args[1] === "capabilities") return this.protokoll === 3 ? faehigkeiten : { version: 2, ok: true, result: [{ name: "play" }, { name: "queue.list" }] };
    if (args[1] === "state") return this.protokoll === 3 ? this.zustand3 : this.antwort2;
    if (args[1] === "call") return this.protokoll === 3 ? ruf3(args) : { version: 2, ok: true, job: { state: "succeeded", operation: args[2], result: { ok: true } } };
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }

  async ok(args: string[], opts?: { timeoutMs?: number }): Promise<void> {
    this.okAufrufe.push({ args, opts });
    if (this.tot) throw new Error(NICHT_UNTER_WEGS);
  }

  async text(args: string[], _opts?: { timeoutMs?: number }): Promise<string> {
    if (args[0] === "device" && args[1] === "list") return "* default\n";
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }

  startDaemon(_onExit: (code: number | null, ausgabe: string) => void): void {}

  async stream(args: string[], onLine: (line: string) => void, _signal?: AbortSignal): Promise<void> {
    this.stromThemen.push(args);
    this.lineCb = onLine;
    await new Promise<void>(() => undefined);
  }

  emit(line: string): void {
    this.lineCb?.(line);
  }
}

async function brücke(transport: CliampTransport, onEvent?: (event: PlayerEvent) => void) {
  const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport, dataDir: await dataDir(), ...(onEvent ? { onEvent } : {}) });
  await bridge.start();
  return bridge;
}

const dirs: string[] = [];
async function dataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-bug0437-"));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

/** Ein spielender Zustand nach `ipc/types.go`: `title` ist der Song, `station` der Sender (headless.md). */
const spielend: Json = {
  ...gestoppt,
  revision: 7,
  player: { state: "playing", position: 42.5, duration: 183, seekable: true, buffering: false, detached: false },
  track: {
    path: "https://ice5.somafm.com/dronezone-128-mp3",
    title: "Song",
    artist: "Artist",
    duration: 183,
    index: 3,
    play_next: 2,
    favorite: true,
    stream_title: "Artist - Song",
    station: "Drone Zone",
  },
  queue: { ...(gestoppt.queue as Json), revision: 7, index: 3, length: 15, play_next: 2, shuffle: true, repeat: "all", source: "Lofi" },
  settings: { ...(gestoppt.settings as Json), volume: -6, speed: 1.25, mono: true, device: "default" },
};

describe("Mundart-Transport: cliamp 3 unter den Namen von 2.4.1 (BUG-0437)", () => {
  it("Fähigkeiten: die 68 Methoden erscheinen als die Operationen des Vertrags, in der Reihenfolge von cliamp", async () => {
    const t = new DaemonTransport();
    const bridge = await brücke(mitCliampDialekt(t));
    expect(bridge.status()).toEqual({
      status: "running",
      device: "ok",
      capabilities: [
        "device", "history.clear", "history", "mono", "next", "runtime.next", "pause", "play", "prev", "runtime.prev",
        "seek", "seek.absolute", "speed", "stop", "toggle", "runtime.toggle", "volume", "volume.adjust", "playnext.list",
        "queue.list", "runtime.queue.list", "repeat", "shuffle", "runtime.status",
      ],
    });
    expect(t.jsonAufrufe.filter((a) => a[1] === "capabilities")).toEqual([["remote", "capabilities"]]); // kein Sucher zusätzlich
    bridge.stop();
  });

  it("Zustand: die Gruppen player/track/queue/settings werden der Snapshot, den die Oberfläche liest", async () => {
    const t = new DaemonTransport();
    const bridge = await brücke(mitCliampDialekt(t));
    expect(await bridge.state()).toMatchObject({
      state: "stopped",
      track: null,
      total: 15,
      index: 0,
      playlist_revision: 1,
      repeat: "off",
      volume: 0,
      speed: 1,
      mono: false,
      eq_preset: "Flat",
    });
    t.zustand3 = spielend;
    expect(await bridge.state()).toMatchObject({
      state: "playing",
      position: 42.5,
      duration: 183,
      seekable: true,
      track: { title: "Song", artist: "Artist", station: "Drone Zone", stream_title: "Artist - Song", duration_secs: 183, bookmark: true, queue_position: 2 },
      total: 15,
      index: 3,
      play_next_total: 2,
      shuffle: true,
      repeat: "all",
      playlist: "Lofi",
      volume: -6,
      speed: 1.25,
      mono: true,
      device: "default",
    });
    expect(await bridge.state()).not.toHaveProperty("player"); // die Gestalt von 3 bleibt draußen
    bridge.stop();
  });

  it("Befehle: Methode und Parameter heißen wie in Protokoll 3, `--wait` fällt weg, das Ergebnis kommt ohne Job an", async () => {
    const rufe: [op: string, params: Json, methode: string, params3?: string][] = [
      ["play", {}, "player.play"],
      ["pause", {}, "player.pause"],
      ["stop", {}, "player.stop"],
      ["toggle", {}, "player.toggle"],
      ["next", {}, "player.next"],
      ["prev", {}, "player.prev"],
      ["runtime.toggle", {}, "player.toggle"],
      ["runtime.next", {}, "player.next"],
      ["runtime.prev", {}, "player.prev"],
      ["seek", { value: 10 }, "player.seek", '{"delta":10}'],
      ["seek.absolute", { value: 90 }, "player.seek", '{"position":90}'],
      ["speed", { value: 1.25 }, "player.speed", '{"ratio":1.25}'],
      ["volume", { value: -6 }, "player.volume", '{"db":-6}'],
      ["volume.adjust", { value: 5 }, "player.volume", '{"delta":5}'],
      ["mono", { name: "on" }, "player.mono", '{"enabled":true}'],
      ["mono", { name: "toggle" }, "player.mono"],
      ["shuffle", { name: "off" }, "queue.shuffle", '{"enabled":false}'],
      ["repeat", { name: "all" }, "queue.repeat", '{"mode":"all"}'],
      ["repeat", { name: "cycle" }, "queue.repeat"],
      ["device", { name: "list" }, "device.list"],
      ["device", { name: "Focusrite" }, "device.set", '{"name":"Focusrite"}'],
      ["history", { limit: 20 }, "history.list", '{"limit":20}'],
      ["history.clear", {}, "history.clear"],
      ["playnext.list", {}, "playnext.list"],
      ["queue.list", {}, "queue.list", '{"limit":500}'],
      ["runtime.queue.list", {}, "queue.list", '{"limit":500}'],
      ["runtime.status", {}, "state.get"],
    ];
    // Das Fenster des Vertrags ist vollständig übersetzt — keine Operation bleibt beim alten Namen.
    expect([...new Set(rufe.map(([op]) => op))].sort()).toEqual([...PLAYER_CONTROL_OPS].sort());

    const t = new DaemonTransport();
    const bridge = await brücke(mitCliampDialekt(t));
    for (const [op, params, methode, params3] of rufe) {
      const res = await bridge.call(op, params);
      expect(res.ok, op).toBe(true);
      expect(t.jsonAufrufe.at(-1), op).toEqual(["remote", "call", methode, ...(params3 ? ["--params", params3] : [])]);
    }
    // Jede Methode steht in der echten Fähigkeitenliste — mit einem erfundenen Namen hätte die Attrappe unknown_method geworfen.
    expect((await bridge.call("queue.list")).result).toBe(warteschlange);
    bridge.stop();
  });

  it("ein Fehler von cliamp steht im Satz — nicht „antwortet nicht“", async () => {
    const bridge = await brücke(mitCliampDialekt(new DaemonTransport()));
    const res = await bridge.call("volume", { value: "laut" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('cliamp-Befehl fehlgeschlagen: volume — invalid_params: player.volume needs exactly one of "db" or "delta"');
    bridge.stop();
  });

  it("Ereignisse: der Strom abonniert die Themen von Protokoll 3, die Zeilen heißen wie in 2 und behalten ihre Last", async () => {
    const t = new DaemonTransport();
    const events: PlayerEvent[] = [];
    const bridge = await brücke(mitCliampDialekt(t), (e) => events.push(e));
    expect(t.stromThemen).toEqual([["remote", "events", "state", "job"]]);
    for (const line of ereignisse) t.emit(line);
    t.emit(JSON.stringify({ version: 3, event: "events.overflow", seq: 8, time_ms: 1, data: { resubscribe: true } }));
    t.emit("{ kein json");
    expect(events.map((e) => e.event)).toEqual(["runtime.settings", "runtime.state", "runtime.playback", "runtime.playlist", "events.overflow", "unreadable"]);
    expect(events[1]).toMatchObject({ seq: 5, retained: true, data: { player: { state: "stopped" }, queue: { length: 15 } } });
    bridge.stop();
  });

  it("open: Protokoll 3 spielt den Link selbst und wartet auf das Laden — die Frist reicht für yt-dlp", async () => {
    const t = new DaemonTransport();
    const bridge = await brücke(mitCliampDialekt(t));
    t.zustand3 = spielend;
    const res = await bridge.playSource({ station: "dronezone" });
    expect(res.ok).toBe(true);
    expect(t.okAufrufe.at(-1)).toEqual({ args: ["open", "cliamp://play?url=https%3A%2F%2Fice5.somafm.com%2Fdronezone-128-mp3"], opts: { timeoutMs: 60_000 } });
    // Der Start aus der Brücke ist „Fortsetzen“ — cliamp 3 lässt es bei laufender Wiedergabe bleiben.
    expect(t.jsonAufrufe.at(-1)).toEqual(["remote", "call", "player.play"]);
    bridge.stop();
  });

  it("lernt die Version aus der Gestalt der Antwort — und verlernt sie, sobald der Daemon anders antwortet", async () => {
    const t = new DaemonTransport();
    t.protokoll = 2;
    const bridge = await brücke(mitCliampDialekt(t));
    // 2.4.1: alles geht unverändert durch — dieselben Aufrufe, dieselben Antworten.
    expect(bridge.status().capabilities).toEqual(["play", "queue.list"]);
    expect(await bridge.state()).toBe(t.antwort2.snapshot);
    await bridge.call("queue.list");
    expect(t.jsonAufrufe.at(-1)).toEqual(["remote", "call", "queue.list", "--wait"]);
    // Update bei laufendem Hub: derselbe Daemon antwortet ab jetzt in Protokoll 3.
    t.protokoll = 3;
    expect(await bridge.state()).toMatchObject({ state: "stopped", total: 15 });
    await bridge.refresh();
    expect(bridge.status().capabilities).toContain("volume.adjust");
    await bridge.call("queue.list");
    expect(t.jsonAufrufe.at(-1)).toEqual(["remote", "call", "queue.list", "--params", '{"limit":500}']);
    // Und zurück (etwa nach einem Pin auf 2.4.1): der nächste Zustand sagt es.
    t.protokoll = 2;
    expect(await bridge.state()).toBe(t.antwort2.snapshot);
    bridge.stop();
  });

  it("ein Protokoll, das niemand hier spricht, bleibt sichtbar — die Lehre aus diesem Fehler", async () => {
    // Ein künftiges cliamp 4: die Antworten haben weder `snapshot` und `result` noch die Gruppen von 3.
    class FremdTransport extends DaemonTransport {
      override async json(args: string[], opts?: { timeoutMs?: number; stdin?: string }): Promise<unknown> {
        if (args[1] === "capabilities") return { protocol: 4, methods: [{ name: "wiedergabe.start" }], topics: [] };
        if (args[1] === "state") return { wiedergabe: { zustand: "halt" } };
        return super.json(args, opts);
      }
    }
    const bridge = await brücke(mitCliampDialekt(new FremdTransport()));
    expect(bridge.status()).toMatchObject({ status: "running", capabilities: [], detail: "cliamp antwortet, meldet aber keine Operation — die Brücke kennt die Gestalt seiner Antworten nicht." });
    bridge.stop();
  });

  it("Daemon weg: der Aufruf scheitert am gleichen Grund wie ohne Mundart — nichts wird verschluckt", async () => {
    const t = new DaemonTransport();
    const transport = mitCliampDialekt(t);
    expect(await transport.json(["remote", "state"])).toEqual({ snapshot: expect.objectContaining({ state: "stopped" }) });
    t.tot = true;
    await expect(transport.json(["remote", "state"])).rejects.toThrow(NICHT_UNTER_WEGS);
    await expect(transport.json(["remote", "call", "player.play"])).rejects.toThrow(NICHT_UNTER_WEGS);
    await expect(transport.ok(["open", "cliamp://play?url=x"])).rejects.toThrow(NICHT_UNTER_WEGS);
  });
});
