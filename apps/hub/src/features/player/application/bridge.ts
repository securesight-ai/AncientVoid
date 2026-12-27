import { join } from "node:path";
import { type PlayerSource, cliampPlayUri, MEDIA_TAB_REGISTRY, MAX_EVENT_BYTES, PlayerCallRequestSchema, PlayerEventSchema, PlayerPasteRecordSchema, PlayerPasteRequestSchema, mediaTabRegistryProblems, type MediaTab, type PlayerEvent, type PlayerPasteRecord, type PlayerStateResponse } from "@ancientvoid/contracts";
import type { PlayerIo } from "./ports.ts";
import type { CliampTransport } from "./transport.ts";

/**
 * EPIC-P104 (ADR-0147): die cliamp-Brücke. cliamp ist eine externe, versionierte
 * Abhängigkeit — die Brücke spricht die Namen, die 2.4.1 hatte; was der Daemon
 * wirklich spricht (2 oder 3, BUG-0437), übersetzt der Transport. Der Daemon gehört cliamp,
 * wir beaufsichtigen ihn nur: ein Neustart mit Backoff, der zweite Fehlversuch macht
 * sichtbar. Alles Große bleibt im REST-Pfad (K5), die Ndjson-Pumpe kürzt sichtbare
 * Platzhalter statt still zu verwerfen.
 * EPIC-P112 T112.27: Paste-JSONL hinter PlayerIo (kein node:fs in application).
 */

export interface PlayerBridgeDeps {
  transport: CliampTransport;
  dataDir: string;
  log?: (level: string, msg: string) => void;
  onEvent?: (event: PlayerEvent) => void;
  startDaemon?: boolean;
  restartDelayMs?: number;
  /** BUG-0429: wie lange die Brücke nach dem Start auf die Antwort des Daemons wartet. */
  daemonWaitMs?: number;
  loadPollMs?: number;
  loadWaitMs?: number;
  /** Datei-I/O — infrastructure liefert `createNodePlayerIo()`. */
  io: PlayerIo;
}

type BridgeStatus = PlayerStateResponse["status"];

/** Befehle, die ohne Tongerät ins Leere laufen — die Liste ist das Sichtbar-Fehler-Fenster. */
const NEEDS_DEVICE = new Set(["play", "toggle", "next", "prev", "seek", "seek.absolute", "speed"]);

export class PlayerBridge {
  private readonly deps: PlayerBridgeDeps;
  private readonly io: PlayerIo;
  private eventSink: ((event: PlayerEvent) => void) | null = null;
  private readonly capabilities = new Set<string>();
  private statusCache: BridgeStatus = { status: "starting", capabilities: [], device: "ok" };
  private lastSnapshot: Record<string, unknown> | null = null;
  private pumpAbort: AbortController | null = null;
  private stopped = false;

  constructor(deps: PlayerBridgeDeps) {
    this.deps = deps;
    this.io = deps.io;
    const problems = mediaTabRegistryProblems(MEDIA_TAB_REGISTRY);
    if (problems.length) throw new Error(`MediaTab-Registry ungültig: ${problems.join(" ")}`);
  }

  async start(): Promise<void> {
    if (!(await this.probe())) {
      await this.restartDaemonOnce("Erstzustand");
    } else {
      await this.refresh();
    }
    this.startPump();
  }

  stop(): void {
    this.stopped = true;
    this.pumpAbort?.abort();
  }

  status(): BridgeStatus {
    return this.statusCache;
  }

  async refresh(): Promise<BridgeStatus> {
    const caps = await this.safeJson(["remote", "capabilities"]);
    if (!caps) return this.statusCache;
    this.capabilities.clear();
    for (const c of (caps as { result?: { name: string }[] }).result ?? []) this.capabilities.add(c.name);
    const device = await this.checkDevice();
    // BUG-0437: cliamp antwortete in Protokoll 3, und „running“ ohne eine einzige Operation war das stille
    // Bild. Meldet ein antwortendes cliamp nichts, was die Brücke kennt, sagt sie das — auch für ein Protokoll 4.
    const leer = this.capabilities.size === 0;
    this.statusCache = {
      status: "running",
      capabilities: [...this.capabilities],
      device,
      ...(leer ? { detail: "cliamp antwortet, meldet aber keine Operation — die Brücke kennt die Gestalt seiner Antworten nicht." } : {}),
    };
    return this.statusCache;
  }

  /** Zustand aus cliamp (K5: voller Snapshot hier, nie als Event). */
  async state(): Promise<Record<string, unknown> | null> {
    const res = await this.safeJson(["remote", "state"]);
    const snap = (res as { snapshot?: Record<string, unknown> } | null)?.snapshot ?? null;
    if (snap && Object.keys(snap).length > 0) {
      this.lastSnapshot = snap;
      return snap;
    }
    // BUG-0352 (Issue #784): cliamp antwortet unter Last gelegentlich mit leerem
    // stdout (exit 0) — der letzte bekannte Zustand bleibt sichtbar statt zu flackern.
    return this.lastSnapshot;
  }

  /** Wartet sichtbar, bis der Daemon ein Medium meldet (BUG-0351) — ohne Beweis kein Start. */
  private async waitForLoad(): Promise<boolean> {
    const pollMs = this.deps.loadPollMs ?? 150;
    const deadline = Date.now() + (this.deps.loadWaitMs ?? 3000);
    for (;;) {
      const snap = await this.state();
      if (snap && (snap.track || (Array.isArray(snap.queue) && snap.queue.length > 0))) return true;
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  async call(op: string, params: Record<string, unknown> = {}): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    const req = PlayerCallRequestSchema.safeParse({ op, params });
    if (!req.success) return { ok: false, error: "Befehl nicht im Kontroll-Fenster (Contract PLAYER_CONTROL_OPS)." };
    if (!this.capabilities.has(op)) return { ok: false, error: `cliamp meldet die Operation „${op}“ nicht — nichts gesendet (PM104-4).` };
    if (this.statusCache.device === "none" && NEEDS_DEVICE.has(op)) return { ok: false, error: "kein Audioausgang erreichbar — Befehl nicht gesendet." };
    const args = ["remote", "call", op];
    if (op === "queue.list" || op === "runtime.queue.list") args.push("--wait");
    if (Object.keys(params).length) args.push("--params", JSON.stringify(params));
    const res = await this.safeJson(args);
    const job = (res as { job?: { state?: string; result?: unknown; error?: unknown } } | null)?.job;
    if (!job) return { ok: false, error: "cliamp antwortet nicht auf den Befehl." };
    if (job.state === "failed") {
      // Fail loud: was cliamp zum Scheitern gesagt hat, steht im Satz — nicht nur der Name.
      const grund = fehlerText(job.error);
      return { ok: false, error: `cliamp-Befehl fehlgeschlagen: ${op}${grund ? ` — ${grund}` : ""}` };
    }
    return { ok: true, result: job.result ?? { state: job.state } };
  }

  /** Paste-Fläche: validierte YouTube-URL → `cliamp open cliamp://play?url=…` (Der Link, ein Argument, keine Shell)
   * und dann der Start durchs Kontroll-Fenster — cliamp spielt nach `open` nicht von selbst (Praxis 04.12.). */
  async paste(rawUrl: string): Promise<{ ok: boolean; record: PlayerPasteRecord }> {
    const parsed = PlayerPasteRequestSchema.safeParse({ url: rawUrl });
    if (!parsed.success) {
      return this.recordPaste(rawUrl, false, "nur YouTube-Links (https) landen bei cliamp — Deezer/Spotify bitte im Streaming-Tab").then((record) => ({ ok: false, record }));
    }
    const result = await this.openAndPlay(cliampPlayUri(parsed.data.url));
    const record = await this.recordPaste(parsed.data.url, result.ok, result.error);
    return { ok: result.ok, record };
  }

  async playSource(source: PlayerSource) {
    if (!this.capabilities.has("play") || this.statusCache.device === "none") {
      return { ok: false, error: "Wiedergabe nicht verfügbar" };
    }
    const params = "station" in source
      ? "url=" + encodeURIComponent(`https://ice5.somafm.com/${source.station}-128-mp3`)
      : "provider=ytmusic&q=" + encodeURIComponent(source.query);
    return this.openAndPlay("cliamp://play?" + params);
  }

  private async openAndPlay(uri: string): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.deps.transport.ok(["open", uri]);
    } catch (err) {
      return { ok: false, error: String(err).slice(0, 300) };
    }
    // BUG-0351: open lädt asynchron. Ein sofortiges play träfe die leere Liste.
    if (!(await this.waitForLoad())) {
      return { ok: false, error: "Medium wurde nicht geladen — Start nicht gesendet (BUG-0351)." };
    }
    return this.call("play", {});
  }

  /** Die Historie ist die JSONL-Datei — K7: beim nächsten Blick ist sie noch da. */
  async pastes(): Promise<PlayerPasteRecord[]> {
    let raw: string;
    try {
      raw = await this.io.readFileUtf8(join(this.deps.dataDir, "player-pastes.jsonl"));
    } catch {
      return [];
    }
    return raw
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => PlayerPasteRecordSchema.parse(JSON.parse(line)))
      .slice(-50);
  }

  tabs(): readonly MediaTab[] {
    return MEDIA_TAB_REGISTRY;
  }

  /** Visstream-Roh.frames (T104.6): ndjson von `cliamp visstream`, pro request-Signal laufend. */
  visstream(onLine: (line: string) => void, signal: AbortSignal): Promise<void> {
    return this.deps.transport.stream(["visstream"], onLine, signal);
  }

  /** Der Hub hängt hier seinen SSE-Kanal dran; der Contract-Eventsink bleibt erhalten. */
  setEventSink(sink: ((event: PlayerEvent) => void) | null): void {
    this.eventSink = sink;
  }

  private async recordPaste(url: string, ok: boolean, detail?: string): Promise<PlayerPasteRecord> {
    const record = PlayerPasteRecordSchema.parse({ id: crypto.randomUUID(), url, at: new Date().toISOString(), ok, ...(detail ? { detail } : {}) });
    await this.io.appendFile(join(this.deps.dataDir, "player-pastes.jsonl"), `${JSON.stringify(record)}\n`);
    return record;
  }

  private async checkDevice(): Promise<"ok" | "none"> {
    if (!this.capabilities.has("device")) return "none";
    try {
      // Der remote-call-Zweig `device` ist ein Setter (move-sink-input) — die Liste kommt nur
      // über `device list` (BUG-0350, Praxis 04.12.). Leere Liste => sichtbar „kein Audioausgang“.
      const out = await this.deps.transport.text(["device", "list"]);
      return out.trim() ? "ok" : "none";
    } catch {
      return "none";
    }
  }

  private async probe(): Promise<boolean> {
    return (await this.safeJson(["remote", "state"])) !== null;
  }

  private async safeJson(args: string[]): Promise<unknown | null> {
    try {
      return await this.deps.transport.json(args);
    } catch {
      return null;
    }
  }

  /** AC-P104-1: einmal mit Backoff, der zweite Fehlversuch bleibt sichtbar — kein Endlos-Neustart. */
  private async restartDaemonOnce(why: string): Promise<boolean> {
    if (this.deps.startDaemon === false) {
      this.statusCache = { status: "unavailable", capabilities: [], device: "ok", detail: "Daemon-Start nicht freigeschaltet — cliamp läuft nicht." };
      return false;
    }
    await new Promise((r) => setTimeout(r, this.deps.restartDelayMs ?? 1000));
    const fehlstart = await this.startDaemon(why);
    if (fehlstart === null) return true;
    this.statusCache = { status: "unavailable", capabilities: [], device: "ok", detail: nichtErreichbar(fehlstart) };
    return false;
  }

  /**
   * BUG-0429 (Issue #1551): `cliamp --daemon` ist der Daemon selbst und beendet sich nicht — gestartet
   * heißt hier: er antwortet auf `remote state`. Endet der Prozess vor der Antwort (nicht installiert,
   * Exit ≠ 0), ist das ein Fehlstart und wird sofort sichtbar; Exit 0 ohne Antwort wartet bis zur Frist.
   * BUG-0438 (Issue #1595): zurück kommt der Grund des Fehlstarts — was der Start auf stderr sagte
   * („cliamp is already running“) und was ein noch laufender Daemon `remote state` antwortet —, `null`
   * bei Erfolg. Antwortet der Daemon erst nach dem Ende des Starts, zählt er als da.
   */
  private async startDaemon(why: string): Promise<string | null> {
    let exit: number | null | undefined;
    let ausgabe = "";
    let up = false;
    try {
      this.deps.transport.startDaemon((code, text) => {
        exit ??= code;
        ausgabe = text;
        if (up && code !== 0) this.deps.log?.("warn", `cliamp-Daemon endete (${why}) mit Exit ${code ?? "Fehler"}${mitGrund(text)}.`);
      });
    } catch (err) {
      const grund = String(err).slice(0, 200);
      this.deps.log?.("warn", `cliamp-Neustart (Daemon) fehlgeschlagen (${why}): ${grund}`);
      return grund;
    }
    const waitMs = this.deps.daemonWaitMs ?? 10_000;
    const antwort = (await this.waitUntilUp(() => exit, waitMs)) ? null : await this.antwortDesDaemons();
    if (antwort === null) {
      up = true;
      await this.refresh();
      return null;
    }
    const frist = exit === undefined ? `keine Antwort innerhalb von ${Math.round(waitMs / 1000)} s` : `Prozess endete mit Exit ${exit ?? "Fehler"}`;
    const grund = `${frist}${mitGrund(ausgabe)}; remote state: ${antwort}`;
    this.deps.log?.("warn", `cliamp-Neustart (Daemon) fehlgeschlagen (${why}): ${grund}`);
    return grund;
  }

  /** Was `remote state` nach einem Fehlstart sagt — `null`, wenn der Daemon antwortet. */
  private async antwortDesDaemons(): Promise<string | null> {
    try {
      await this.deps.transport.json(["remote", "state"]);
      return null;
    } catch (err) {
      return fehlerText(err) || String(err);
    }
  }

  /** Wartet, bis der Daemon antwortet — oder gibt auf: Fehlstart (Prozess endete vor der Antwort) oder Frist abgelaufen. */
  private async waitUntilUp(exit: () => number | null | undefined, waitMs: number): Promise<boolean> {
    const deadline = Date.now() + waitMs;
    while (!(await this.probe())) {
      const code = exit();
      if ((code !== undefined && code !== 0) || Date.now() >= deadline) return false;
      await new Promise((r) => setTimeout(r, 200));
    }
    return true;
  }

  private startPump(): void {
    if (this.stopped) return;
    this.pumpAbort = new AbortController();
    void (async () => {
      await this.pump(this.pumpAbort!.signal);
      if (this.stopped || this.pumpAbort?.signal.aborted) return;
      // Die Pumpe endete ungeplant — der Daemon lebt vielleicht noch, dann nur neu pumpen.
      if (await this.probe()) {
        this.startPump();
        return;
      }
      if (await this.restartDaemonOnce("Pumpe")) this.startPump();
    })();
  }

  private async pump(signal: AbortSignal): Promise<void> {
    await this.deps.transport.stream(["remote", "events", "runtime.state", "runtime.job"], (line) => this.forward(line), signal);
  }

  /** K5: ein Event > 4 KB geht als gekürzter Platzhalter durch, unlesbares bleibt als „unreadable“ sichtbar. */
  private forward(line: string): void {
    const parsed = PlayerEventSchema.safeParse(safeJsonParse(line));
    if (!parsed.success) {
      this.deps.onEvent?.({ event: "unreadable", seq: -1, data: { line: line.slice(0, 200) } });
      return;
    }
    const event: PlayerEvent = { ...parsed.data };
    if (event.data && JSON.stringify(event).length > MAX_EVENT_BYTES) {
      event.data = { truncated: true, note: "Daten aus vollem Snapshot via REST (cliamp remote state)." };
    }
    this.eventSink?.(event);
    this.deps.onEvent?.(event);
  }
}

function safeJsonParse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/** Der Fehler eines gescheiterten Auftrags: ein Text oder `{code, message}` — fehlt er, bleibt der Satz beim Namen. */
function fehlerText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") return (error as { message: string }).message;
  return "";
}

/** Was ein Start auf stderr sagte: die letzte Zeile, nach einem Gedankenstrich — nichts, wenn er schwieg. */
function mitGrund(ausgabe: string): string {
  const zeile = ausgabe
    .split("\n")
    .map((linie) => linie.trim())
    .filter(Boolean)
    .at(-1)
    ?.slice(0, 300);
  return zeile ? ` — ${zeile}` : "";
}

/** Die Meldung von cliamp, wenn schon ein Daemon läuft — der Fall nach einem Update mit laufendem Daemon. */
const LAEUFT_SCHON = /already running/i;

/**
 * Der Status, wenn der Daemon nicht hochkommt (BUG-0438): der Grund des Fehlstarts steht auf dem Handy,
 * nicht nur im Journal. Bei „already running“ kommt der Ausweg vorweg — der Hub beendet keinen Daemon,
 * er kann nicht beweisen, dass der laufende seiner ist (nach einem Update mit laufendem Daemon ist es
 * typisch einer anderer Version). Der Contract begrenzt `detail` auf 300 Zeichen.
 */
function nichtErreichbar(grund: string): string {
  const text = LAEUFT_SCHON.test(grund)
    ? `Ein cliamp-Daemon läuft schon und antwortet dem installierten cliamp nicht — ihn beenden, dann den Hub neu starten. Der Start sagte: ${grund}`
    : `cliamp nicht erreichbar — Neustart gescheitert: ${grund}`;
  return text.length <= 300 ? text : `${text.slice(0, 299)}…`;
}
