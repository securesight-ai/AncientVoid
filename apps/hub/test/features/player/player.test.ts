// Tier A. EPIC-P104 (ADR-0147): die Brücke sieht den Transport nur durch seine eigene
// Schnittstelle — hier als Fake, damit Störfälle determinatisch sind (kein echter cliamp).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerStateResponseSchema } from "@ancientvoid/contracts";
import { PlayerBridge, type CliampTransport, defaultPlayerIo } from "../../../src/features/player/index.ts";

type Json = Record<string, unknown>;

class FakeTransport implements CliampTransport {
  readonly sent: string[][] = [];
  readonly okSent: string[][] = [];
  readonly order: string[] = [];
  alive = true;
  capabilities: Json[] = [{ name: "play", description: "", async: true, parameters: [] }, { name: "device", description: "", async: true, parameters: ["name"] }];
  deviceListText = "* default\n";
  // BUG-0352: simuriert den echten Daemon, der unter Last mit leerem stdout antwortet
  // (exit 0, nicht parsebar) — der Transport wirft beim Parse, wie im Leben.
  emptyState = false;
  // BUG-0351: >0 means „gemeldet geladen erst nach N Blicken auf den Zustand nach open“.
  loadAfterPolls = 0;
  // BUG-0438: was `remote state` sagt, wenn es scheitert — etwa die Protokoll-Abweisung eines alten Daemons —
  // und ab dem wievielten Ruf es wieder antwortet (unendlich: immer).
  stateFehler: string | null = null;
  stateHeiltNach = Number.POSITIVE_INFINITY;
  private stateRufe = 0;
  private lineCb: ((line: string) => void) | null = null;
  private streamExit: (() => void) | null = null;
  private opened = false;
  private stateAfterOpen = 0;

  async json(args: string[]): Promise<unknown> {
    this.sent.push(args);
    this.order.push(`json ${args.join(" ")}`);
    if (!this.alive) throw new Error("connect:ENOENT");
    if (args[1] === "capabilities") return { version: 2, ok: true, result: this.capabilities };
    if (args[1] === "state") {
      this.stateRufe += 1;
      if (this.stateFehler && this.stateRufe <= this.stateHeiltNach) throw new Error(this.stateFehler);
      if (this.emptyState) throw new Error("Unexpected end of JSON input");
      if (this.opened && this.loadAfterPolls > 0) this.stateAfterOpen += 1;
      const loaded = !this.opened || this.loadAfterPolls <= 0 || this.stateAfterOpen >= this.loadAfterPolls;
      return { version: 2, ok: true, snapshot: loaded ? { state: "stopped", track: { title: "attrappe" } } : { state: "stopped" } };
    }
    if (args[1] === "call") return { version: 2, ok: true, job: this.jobFehler === undefined ? { state: "queued", operation: args[2] } : { state: "failed", operation: args[2], error: this.jobFehler } };
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }

  async text(args: string[]): Promise<string> {
    this.sent.push(args);
    this.order.push(`text ${args.join(" ")}`);
    if (!this.alive) throw new Error("connect:ENOENT");
    if (args[0] === "device" && args[1] === "list") return this.deviceListText;
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }

  async ok(args: string[]): Promise<void> {
    this.okSent.push(args);
    this.order.push(`ok ${args.join(" ")}`);
    if (args[0] === "open") this.opened = true;
    if (!this.alive) throw new Error("connect:ENOENT");
  }

  /** Ein Auftrag, der fehlschlägt: `error`, wie cliamp ihn meldet — ein Text oder `{code, message}`. */
  jobFehler: unknown = undefined;
  daemonStarts = 0;
  /** BUG-0429: der Start wird nicht abgewartet — ein Daemon, der nicht antwortet, endet hier mit Exit 1. */
  startError: Error | null = null;
  /** BUG-0438: der Start endet sofort — mit diesem Exit und dem, was der Daemon auf stderr sagte. */
  startExit: number | null = null;
  startMeldung: string | null = null;
  startDaemon(onExit: (code: number | null, ausgabe: string) => void): void {
    this.daemonStarts += 1;
    if (this.startError) throw this.startError;
    if (this.startExit === null && this.alive) return;
    onExit(this.startExit ?? 1, this.startMeldung ?? "");
  }

  async stream(_args: string[], onLine: (line: string) => void): Promise<void> {
    this.lineCb = onLine;
    await new Promise<void>((resolve) => {
      this.streamExit = resolve;
    });
  }

  emit(line: string): void {
    this.lineCb?.(line);
  }

  closeStream(): void {
    this.streamExit?.();
  }
}

const dirs: string[] = [];
async function dataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p104-"));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

it("öffnet nur feste Sender und kodiert die Titelsuche als einen Parameter", async () => {
  const transport = new FakeTransport();
  const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport, dataDir: await dataDir() });
  await bridge.refresh();
  expect((await bridge.playSource({ station: "dronezone" })).ok).toBe(true);
  expect((await bridge.playSource({ query: "A&B #1" })).ok).toBe(true);
  expect(transport.okSent).toEqual([
    ["open", "cliamp://play?url=https%3A%2F%2Fice5.somafm.com%2Fdronezone-128-mp3"],
    ["open", "cliamp://play?provider=ytmusic&q=A%26B%20%231"],
  ]);
});

describe("PlayerBridge — I/O pro Instanz (T112.124)", () => {
  it("zwei Bridges lesen ihre Paste-Liste über ihr eigenes I/O", async () => {
    const line = (url: string) => JSON.stringify({ id: "3fd1285c-17c6-48eb-9c17-00ad603f7656", url, at: "2026-12-17T10:00:00.000Z", ok: true });
    const withFile = (content: string) => new PlayerBridge({ io: { ...defaultPlayerIo(), readFileUtf8: async () => content }, transport: new FakeTransport(), dataDir: "/nirgends" });
    const one = withFile("");
    const two = withFile(`${line("https://a.example/1")}\n`);
    expect(await one.pastes()).toEqual([]);
    expect(await two.pastes()).toHaveLength(1);
    expect(await one.pastes()).toEqual([]);
  });
});

describe("PlayerBridge — Störfälle (P104 Premortem)", () => {
  it("AC-P104-1: Daemon weg → ein Restart mit Backoff, zweiter Fehlversuch macht sichtbar „unavailable“", async () => {
    const t = new FakeTransport();
    const events: Json[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), restartDelayMs: 10, onEvent: (e) => events.push(e as Json) });
    // Startphase: Daemon nicht erreichbar — der Supervisor startet ihn, schafft den
    // zweiten Fehlversuch aber nicht; danach bringt refresh() ihn wieder ans Licht.
    t.alive = false;
    await bridge.start();
    expect(bridge.status().status).toBe("unavailable");
    t.alive = true;
    await bridge.refresh();
    expect(bridge.status().status).toBe("running");
    // Störfall: Stream stirbt, Daemon weg, Neustat verscharft — zweiter Fehlversuch macht sichtbar.
    t.alive = false;
    t.closeStream();
    await new Promise((r) => setTimeout(r, 300));
    expect(bridge.status().status).toBe("unavailable");
    expect(bridge.status().detail).toContain("Neustart");
    expect(t.daemonStarts).toBe(2);
  }, 10_000);

  // BUG-0438 (Issue #1595): Nach einem cliamp-Update läuft der alte Daemon weiter; `cliamp --daemon` antwortet
  // „cliamp is already running (socket …)“, Exit 1, und `remote state` scheitert am Protokoll. Der Hub sagte nur
  // „Prozess endete mit Exit 1“ — im Journal wie im Status, den das Handy zeigt.
  it("BUG-0438: der Start endet sofort mit einer Meldung — Warnung und Status nennen sie und die Antwort des laufenden Daemons", async () => {
    const t = new FakeTransport();
    const meldung = "cliamp is already running (socket /home/attrappe/.config/cliamp/cliamp.sock)";
    t.startExit = 1;
    t.startMeldung = meldung;
    t.stateFehler = "the server speaks protocol version 2, this client speaks version 3";
    const warnings: string[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), restartDelayMs: 10, log: (level, msg) => warnings.push(msg) });
    await bridge.start();
    expect(warnings[0]).toBe(
      `cliamp-Neustart (Daemon) fehlgeschlagen (Erstzustand): Prozess endete mit Exit 1 — ${meldung}; remote state: the server speaks protocol version 2, this client speaks version 3`,
    );
    // Der Status ist das, was GET /api/player zeigt: der Ausweg und die Meldung des Daemons stehen vorweg
    // und vollständig; die Antwort von `remote state` steht im Status so weit, wie der Contract (300 Zeichen)
    // hergibt — vollständig im Journal.
    const detail = bridge.status().detail ?? "";
    expect(bridge.status().status).toBe("unavailable");
    expect(detail).toContain(meldung);
    expect(detail).toContain("Hub neu starten");
    expect(PlayerStateResponseSchema.safeParse({ status: bridge.status(), snapshot: null }).success).toBe(true);
    bridge.stop();
  });

  it("BUG-0438: sagt der Daemon viel, bleibt der Status im Contract (detail höchstens 300 Zeichen) und endet mit „…“", async () => {
    const t = new FakeTransport();
    t.startExit = 1;
    t.startMeldung = `${"Zeile einer langen Ausgabe. ".repeat(60)}\ncliamp is already running (socket /home/attrappe/.config/cliamp/cliamp.sock)`;
    t.stateFehler = "x".repeat(1000);
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), restartDelayMs: 10 });
    await bridge.start();
    const { detail } = bridge.status();
    expect(detail).toBeDefined();
    expect(detail!.length).toBeLessThanOrEqual(300);
    expect(detail!.endsWith("…")).toBe(true);
    expect(PlayerStateResponseSchema.safeParse({ status: bridge.status(), snapshot: null }).success).toBe(true);
    // Die letzte Zeile ist die Meldung — nicht der Anfang eines langen Sturzes —, und sie steht vor der Kürzung.
    expect(detail).toContain("cliamp is already running (socket /home/attrappe/.config/cliamp/cliamp.sock)");
    bridge.stop();
  });

  // Antwortet ein Daemon, obwohl der eigene Start endete („already running“, gleiche Version — etwa vom Nutzer
  // gestartet), arbeitet die Brücke mit ihm: „gestartet“ heißt seit BUG-0429 „er antwortet auf remote state“.
  // Der erste Ruf scheitert (kein Daemon), der zweite in der Wartezeit auch — der dritte, nach dem Ende des
  // Starts, antwortet: erst dann ist der Daemon da.
  it("BUG-0438: antwortet ein Daemon, obwohl der eigene Start endete, läuft die Brücke mit ihm — kein falsches „unavailable“", async () => {
    const t = new FakeTransport();
    t.startExit = 1;
    t.startMeldung = "cliamp is already running (socket /home/attrappe/.config/cliamp/cliamp.sock)";
    t.stateFehler = "connect:ENOENT";
    t.stateHeiltNach = 2;
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), restartDelayMs: 10 });
    await bridge.start();
    expect(bridge.status().status).toBe("running");
    expect(t.daemonStarts).toBe(1);
    bridge.stop();
  });

  it("BUG-0429: wirft der Daemon-Start selbst, bleibt das sichtbar — auch aus der Pumpe, ohne unbehandelte Ablehnung", async () => {
    const t = new FakeTransport();
    t.alive = false;
    t.startError = new Error("spawn EINVAL");
    const warnings: string[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), restartDelayMs: 10, log: (level, msg) => warnings.push(msg) });
    await bridge.start();
    t.closeStream(); // die Pumpe endet → zweiter Versuch aus dem Supervisor-Pfad
    await vi.waitFor(() => expect(t.daemonStarts).toBe(2));
    expect(bridge.status().status).toBe("unavailable");
    expect(warnings.filter((w) => w.includes("spawn EINVAL"))).toHaveLength(2);
    bridge.stop();
  });

  it("BUG-0437: meldet ein antwortendes cliamp keine einzige Operation, bleibt das sichtbar — nicht „running“ ohne alles", async () => {
    const t = new FakeTransport();
    t.capabilities = []; // ein Protokoll, das die Brücke nicht kennt, sieht von außen so aus
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir() });
    await bridge.start();
    expect(bridge.status()).toEqual({
      status: "running",
      capabilities: [],
      device: "none",
      detail: "cliamp antwortet, meldet aber keine Operation — die Brücke kennt die Gestalt seiner Antworten nicht.",
    });
    bridge.stop();
  });

  it("AC-P104-3: leere Geräteliste → „kein Audioausgang“, der Abspielbefehl endet sichtbar im Fehler", async () => {
    const t = new FakeTransport();
    t.deviceListText = "";
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir() });
    await bridge.start();
    expect(bridge.status().device).toBe("none");
    const res = await bridge.call("play", {});
    expect(res.ok).toBe(false);
    expect(String(res.ok === false && res.error)).toContain("kein Audioausgang");
    expect(t.sent.filter((a) => a[2] === "play")).toHaveLength(0);
  });

  it("AC-P104-4: Capability-Gate — was cliamp nicht meldet, wird nie blind gesendet", async () => {
    const t = new FakeTransport();
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir() });
    await bridge.start();
    const res = await bridge.call("queue.list", {});
    expect(res.ok).toBe(false);
    expect(t.sent.filter((a) => a[2] === "queue.list")).toHaveLength(0);
    const ok = await bridge.call("play", {});
    expect(ok.ok).toBe(true);
    expect(t.sent.some((a) => a[2] === "play")).toBe(true);
  });

  it("K5: volles Event geht durch, ein über 4 KB großes Data-Feld wird gekürzt und bleibt sichtbar", async () => {
    const t = new FakeTransport();
    const events: Json[] = [];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir(), onEvent: (e) => events.push(e as Json) });
    await bridge.start();
    t.emit(JSON.stringify({ event: "runtime.state", seq: 1, data: { state: "playing" } }));
    t.emit(JSON.stringify({ event: "runtime.state", seq: 2, data: { blob: "x".repeat(5000) } }));
    t.emit("{ kein json");
    await new Promise((r) => setTimeout(r, 50));
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ event: "runtime.state", seq: 1, data: { state: "playing" } });
    expect(JSON.stringify(events[1]).length < 4096).toBe(true);
    expect(events[1]!.data).toMatchObject({ truncated: true });
    expect(events[2]!.event).toBe("unreadable");
  });

  it("Paste: YouTube-URL wird validiert, als cliamp://-URI gegeben, dann explicit gestartet und in die JSONL-Historie geschrieben", async () => {
    const dir = await dataDir();
    const t = new FakeTransport();
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: dir });
    await bridge.start();
    const res = await bridge.paste("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(res.ok).toBe(true);
    expect(t.okSent.at(-1)?.join(" ")).toBe(`open cliamp://play?url=${encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ")}`);
    // cliamp spielt nach `open` nicht von selbst (Praxis 04.12.) — der Start geht durchs Kontroll-Fenster.
    // BUG-0351: und erst nachdem der Ladezustand bestätigt ist, nicht blind ins Leere.
    expect(t.order.filter((o) => o.startsWith("json remote state")).length).toBeGreaterThan(0);
    expect(t.order.at(-1)).toBe("json remote call play");
    expect(t.sent.some((a) => a[0] === "remote" && a[1] === "call" && a[2] === "play")).toBe(true);
    await bridge.paste("https://open.spotify.com/track/x");
    const hist = await bridge.pastes();
    expect(hist).toHaveLength(2);
    expect(hist[1]).toMatchObject({ url: "https://open.spotify.com/track/x", ok: false });
  });

  it("BUG-0351 Rennwagen: `open` lädt asynchron — die Brücke wartet den Ladezustand ab, bevor sie startet", async () => {
    const dir = await dataDir();
    const t = new FakeTransport();
    t.loadAfterPolls = 2; // der echte Daemon meldet das Medium erst verzögert geladen
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: dir, loadPollMs: 5, loadWaitMs: 500 });
    await bridge.start();
    const res = await bridge.paste("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(res.ok).toBe(true);
    const afterOpen = t.order.slice(t.order.findIndex((o) => o.startsWith("ok open")) + 1);
    expect(afterOpen.slice(0, 2)).toEqual(["json remote state", "json remote state"]);
    expect(afterOpen.at(-1)).toBe("json remote call play");
  });

  it("Paste-Störfall: geladen aber der Start wird gegatet — die Historie zeigt den Grund, fail loud", async () => {
    const dir = await dataDir();
    const t = new FakeTransport();
    t.capabilities = [{ name: "device", description: "", async: true, parameters: ["name"] }];
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: dir });
    await bridge.start();
    const res = await bridge.paste("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(res.ok).toBe(false);
    expect(res.record.detail).toContain("play");
    expect(t.okSent.some((a) => a[0] === "open")).toBe(true);
    const hist = await bridge.pastes();
    expect(hist.at(-1)).toMatchObject({ ok: false });
  });

  it("ein Auftrag, der fehlschlägt, nennt den Grund — einen Text oder {code, message}; ohne bleibt der Satz beim Namen", async () => {
    const t = new FakeTransport();
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir() });
    await bridge.start();
    t.jobFehler = { code: "failed", message: "yt-dlp: ERROR: Sign in to confirm you’re not a bot" };
    expect(await bridge.call("play")).toEqual({ ok: false, error: "cliamp-Befehl fehlgeschlagen: play — yt-dlp: ERROR: Sign in to confirm you’re not a bot" });
    t.jobFehler = "kein Audioausgang";
    expect(await bridge.call("play")).toEqual({ ok: false, error: "cliamp-Befehl fehlgeschlagen: play — kein Audioausgang" });
    t.jobFehler = { code: "failed" };
    expect(await bridge.call("play")).toEqual({ ok: false, error: "cliamp-Befehl fehlgeschlagen: play" });
    bridge.stop();
  });

  it("BUG-0352: cliamp antwortet unter Last leer — die Brücke hält den letzten bekannten Zustand, der Mini-Player flackert nicht", async () => {
    const t = new FakeTransport();
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport: t, dataDir: await dataDir() });
    await bridge.start();
    const first = await bridge.state();
    expect((first as { track?: { title?: string } } | null)?.track?.title).toBe("attrappe");
    t.emptyState = true;
    expect(await bridge.state()).toEqual(first);
  });
});
