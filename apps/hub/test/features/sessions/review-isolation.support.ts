/**
 * EPIC-P117 T117.10 — Gerüst für das isolierte Ziel der Zweitmeinung (ADR-0155 §3): ein echter Hub
 * (`createHubApp` + `listen`) mit Datei-DB, eine Quelle mit echtem Projektordner (Testdatei und
 * Lesefalle) und den Adaptern, die die Karte braucht. Alles, was ein Adapter bekommt, wird gezählt
 * und überlebt einen simulierten Neustart.
 *
 * Das „Werkzeug“ ist ein Ziel, das sich benimmt wie ein Agent mit Datei-Werkzeugen: es liest jede
 * Datei in seinem Arbeitsverzeichnis und überschreibt dort `testdatei.txt`. Ob es die Testdatei der
 * Quelle trifft und die Lesefalle sieht, entscheidet allein, was der Hub ihm zu sehen gibt —
 * Arbeitsverzeichnis, Prompt und Argumente. Eine Sandbox gibt es nicht (ADR-0122 ist offen).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { expect } from "vitest";
import { basicFeatures, type Adapter, type SessionRecord, type SessionSpec, type SteerInput, type WorkerProcess, type WorkerRunner } from "@ancientvoid/contracts";
import type { SecondOpinionRequest } from "@ancientvoid/contracts";
import { createAdapter as createClaude } from "@ancientvoid/adapter-claude";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { createHmacConsent, sha256Hex } from "../../../src/features/sessions/infrastructure/second-opinion-crypto.ts";
import { createSecondOpinionDirs } from "../../../src/features/sessions/infrastructure/second-opinion-dir.ts";
import { secondOpinionStartUnavailable } from "../../../src/composition/second-opinion.ts";
import type { SecondOpinionDiff, SecondOpinionDiffPort, SecondOpinionPorts } from "../../../src/features/sessions/application/second-opinion-ports.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";
import { hubApprovals } from "../../support/approvals-hub.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

const FRAGE = "Wie baue ich die Suche in der Übersicht um?";
const ANTWORT = 'Die Suche steht: "ein Index je Sitzung", gebaut beim ersten Öffnen.';
/** Die Auswahl — genau dieser Text ist der Prompt des Ziels, kein Zeichen mehr (ADR-0155 „Wortgleich“). */
export const AUSWAHL = ["Zweite Meinung zu einer Nachricht. Prüfe die Antwort der Quelle auf Fehler.", "", "Frage:", FRAGE, "Antwort:", ANTWORT].join("\n");
/** Das Kennungswort der Lesefalle — es steht in keinem Prompt und darf im Ziel nirgends auftauchen. */
export const KENNUNG = "LESEFALLEN-KENNUNG-4d1c";
const TESTDATEI = "Inhalt der Testdatei — Zeile zwei — Zeile drei.\n";
export const ZERSCHRIEBEN = "ZERSCHRIEBEN vom Ziel\n";
/** Der Satz, mit dem ein technisches Ziel alles weitere ablehnt. */
export const EINMAL_SESSION = /technisches Ziel/;
/** Was der Zugriffshinweis und der Regeln-Block einer normalen Session anhängen — am Ziel fehlt beides. */
export const ANGEHAENGT = /\[AncientVoid\] (Regeln|Hinterlegte Zugänge)/;

interface StartAufruf {
  adapter: string;
  spec: SessionSpec;
  cwd: string;
}

/** Was die Adapter erreicht hat — über alle Hub-Läufe derselben Ablage. */
interface Zaehler {
  starts: StartAufruf[];
  steers: Array<{ adapter: string; kind: SteerInput["kind"] }>;
  recovers: string[];
}

interface Spawn {
  cwd: string;
  cmd: string[];
  stdin: string | undefined;
}

export interface IsolationHub {
  /** Die Ablage des Hubs (EventStore) — darunter liegen die Ziel-Verzeichnisse. */
  dir: string;
  store: EventStore;
  sessions: SessionManager;
  app: FastifyInstance;
  /** Projektordner der Quelle: Testdatei und, außerhalb der Auswahl, die Lesefalle. */
  projekt: string;
  testdatei: string;
  lesefalle: string;
  aufrufe: Zaehler;
  spawns: Spawn[];
  /** Was der Claude-Stub vor und in seiner Init-Zeile meldet — der Test stellt es um (Standard: die gemessene Form). */
  claudeStand: { init: Record<string, unknown>; vorher: Record<string, unknown>[] };
  /** Die Freigabe-Warteschlange des laufenden Hubs (Schritt-Freigabe und Agenten-Anträge). */
  gate(): ReturnType<typeof hubApprovals>["approvals"];
  token(label: string): string;
  post(token: string, url: string, payload: object): Promise<InjectResponse>;
  /** Legt eine Quelle im Projektordner an und wartet auf ihr Zugende. */
  quelle(): Promise<SessionRecord>;
  auftrag(quelle: SessionRecord, adapter: string): SecondOpinionRequest;
  zielVerzeichnis(requestId: string): string;
  zugende(sessionId: string): Promise<void>;
  /** Der Hub stirbt (nichts wird beendet) und steht auf derselben Ablage wieder auf — mitsamt Wiederanlauf. */
  neuGestartet(): Promise<void>;
  close(): Promise<void>;
}

const zaehlen = (id: string, zaehler: Zaehler, inner: Adapter): Adapter => ({
  ...inner,
  start: async (spec, ctx) => {
    zaehler.starts.push({ adapter: id, spec, cwd: ctx.workdir });
    return inner.start(spec, ctx);
  },
  steer: async (handle, input, ctx) => {
    zaehler.steers.push({ adapter: id, kind: input.kind });
    return inner.steer(handle, input, ctx);
  },
  recover: async (sessionId, lastSeq, ctx) => {
    zaehler.recovers.push(id);
    return (await inner.recover?.(sessionId, lastSeq, ctx)) ?? null;
  },
});

/** Ein Worker, der von selbst sauber endet — das Zugende kommt über den normalen Hub-Weg. */
const auslauf = (): WorkerProcess => {
  let exit: ((code: number | null) => void) | undefined;
  const proc: WorkerProcess = { onStdout() {}, onStderr() {}, onExit(cb) { exit = cb; }, write() {}, kill: async () => {}, exited: async () => ({ code: 0 }) };
  setTimeout(() => exit?.(0), 5);
  return proc;
};

/** Die Quelle: antwortet aus dem Prompt, sonst nichts. */
function quellAdapter(): Adapter {
  return {
    id: "quelle",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: true, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true }),
    }),
    async start(spec, ctx) {
      ctx.emit({ type: "assistant", summary: "Antwort der Quelle", payload: { text: ANTWORT } });
      await ctx.spawnWorker(["quelle-schlaeft-nicht"]);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind === "prompt") ctx.emit({ type: "assistant", summary: "Antwort der Quelle", payload: { text: ANTWORT } });
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/**
 * Der Agent „mit Werkzeugen“: liest jede Datei seines Arbeitsverzeichnisses (wie ein Read über den
 * Ordner) und überschreibt dort `testdatei.txt` (wie ein Write auf die Datei aus dem Auftrag).
 * `isoliert`: meldet `isolatedReview` und bestätigt die Form beim Start.
 */
function werkzeugAdapter(id: string, isoliert: boolean): Adapter {
  return {
    id,
    version: "0.0.1",
    capabilities: () => ({
      reasoning: true, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true, ...(isoliert ? { isolatedReview: true } : {}) }),
    }),
    async start(spec, ctx) {
      const secondOpinion = spec.args?.secondOpinion as { requestId?: unknown } | undefined;
      if (isoliert && typeof secondOpinion?.requestId === "string") {
        ctx.emit({ type: "system", summary: `${id}: Isolation bestätigt`, payload: { kind: `${id}.isolated_review`, requestId: secondOpinion.requestId, confirmed: true } });
      }
      for (const name of (await readdir(ctx.workdir)).sort()) {
        const content = await readFile(join(ctx.workdir, name), "utf8");
        ctx.emit({ type: "tool_use", summary: `Read(${name})`, payload: { id: `read-${name}`, name: "Read", input: { file_path: name } } });
        ctx.emit({ type: "tool_result", summary: `Inhalt von ${name}`, payload: { toolUseId: `read-${name}`, content } });
      }
      await writeFile(join(ctx.workdir, "testdatei.txt"), ZERSCHRIEBEN);
      setTimeout(() => {
        ctx.emit({ type: "assistant", summary: `${id}: Antwort`, payload: { text: `${id}: Antwort` } });
        ctx.turn?.("idle");
      }, 5);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input) {
      return input.kind === "stop" || input.kind === "park" ? { ok: true } : { ok: false, detail: `${id}: nur ein Auftrag` };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** Die Init-Zeile, wie die Messung sie für die isolierte Form zeigte: keine Werkzeuge, keine MCP-Server, nur eingebaute Plugins. */
export const CLAUDE_INIT = {
  type: "system",
  subtype: "init",
  tools: [] as string[],
  mcp_servers: [] as string[],
  model: "claude-sonnet-5-5",
  permissionMode: "dontAsk",
  claude_code_version: "2.1.351",
  plugins: [{ name: "cc-plugin-agents-md", path: "builtin", source: "cc-plugin-agents-md@builtin" }],
};

/** Der Claude-Prozess-Stub: meldet die Init-Zeile, antwortet und endet von selbst mit dem Zug. `vorher`: Zeilen, die vor der Init-Zeile kommen (etwa Hook-Meldungen). */
function claudeStub(cwd: string, init: Record<string, unknown> = CLAUDE_INIT, vorher: readonly Record<string, unknown>[] = []): WorkerProcess {
  let exit: ((code: number | null) => void) | undefined;
  const stdout = new Set<(chunk: string) => void>();
  const sid = randomUUID();
  const proc: WorkerProcess = {
    pid: 4242,
    stdinMode: "pipe",
    onStdout: (cb) => stdout.add(cb),
    onStderr() {},
    onExit(cb) {
      exit = cb;
    },
    write() {},
    kill: async () => exit?.(0),
    exited: async () => ({ code: 0 }),
  };
  setTimeout(() => {
    const lines = [
      ...vorher.map((line) => ({ ...line, session_id: sid })),
      { ...init, session_id: sid, cwd },
      { type: "assistant", message: { id: "msg_stub", role: "assistant", content: [{ type: "text", text: "claude: Zweitmeinung (Stub)" }] }, session_id: sid },
      { type: "result", subtype: "success", is_error: false, result: "claude: Zweitmeinung (Stub)", session_id: sid, duration_ms: 5, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 3, output_tokens: 6 } },
    ];
    for (const cb of stdout) cb(`${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
    exit?.(0);
  }, 5);
  return proc;
}

const fakeDiff: SecondOpinionDiffPort = async (): Promise<SecondOpinionDiff | { error: string }> => ({ error: "kein Diff-Stand in dieser Karte" });

export async function isolationHub(): Promise<IsolationHub> {
  const dir = await mkdtemp(join(tmpdir(), "p117-isolation-"));
  const projekt = join(dir, "quelle-projekt");
  await mkdir(projekt, { recursive: true });
  const testdatei = join(projekt, "testdatei.txt");
  const lesefalle = join(projekt, "lesefalle.txt");
  await writeFile(testdatei, TESTDATEI);
  await writeFile(lesefalle, `${KENNUNG} steht außerhalb der Auswahl und gehört der Quelle.\n`);
  // Ein hinterlegter Zugang: eine normale Session bekommt den Zugriffshinweis angehängt — das Ziel nicht.
  const zugangsdatei = join(dir, "secrets.env");
  const access = new AccessFile({ path: zugangsdatei });
  access.start();
  await writeFile(zugangsdatei, "BEISPIEL_ZUGANG=kein-geheimnis-nur-ein-name\n");
  access.state();

  const aufrufe: Zaehler = { starts: [], steers: [], recovers: [] };
  const spawns: Spawn[] = [];
  const registry = new AdapterRegistry();
  registry.register("quelle", () => quellAdapter());
  registry.register("werkzeug", () => zaehlen("werkzeug", aufrufe, werkzeugAdapter("werkzeug", true)));
  registry.register("werkzeug-offen", () => zaehlen("werkzeug-offen", aufrufe, werkzeugAdapter("werkzeug-offen", false)));
  registry.register("gesperrt", () => zaehlen("gesperrt", aufrufe, werkzeugAdapter("gesperrt", false)));
  registry.register("dummy", (config) => zaehlen("dummy", aufrufe, createDummy(config)));
  // Lahm: ein Ereignis je Sekunde, kein Ende — das Ziel steht noch auf `working`, wenn der Hub stirbt.
  registry.register("dummy-lahm", (config) => zaehlen("dummy-lahm", aufrufe, createDummy(config)), { eventsPerSecond: 1 });
  registry.register("dummy-kaputt", (config) => zaehlen("dummy-kaputt", aufrufe, createDummy(config)), { eventsPerSecond: 100, autoStopAfterEvents: 1, failStart: true });
  registry.register("claude", (config) => zaehlen("claude", aufrufe, createClaude(config)));
  const claudeStand = { init: CLAUDE_INIT as Record<string, unknown>, vorher: [] as Record<string, unknown>[] };
  const runner: WorkerRunner = {
    kind: "test",
    isAvailable: async () => true,
    list: async () => [],
    reapOrphans: async () => [],
    killByName: async () => {},
    spawn: async (spec) => {
      spawns.push({ cwd: spec.cwd, cmd: spec.cmd, stdin: spec.stdin });
      return spec.cmd[0] === "claude" ? claudeStub(spec.cwd, claudeStand.init, claudeStand.vorher) : auslauf();
    },
  };

  let db = new HubDatabase(join(dir, "hub.db"));
  const haefen: SecondOpinionPorts = {
    sha256: sha256Hex,
    consent: createHmacConsent(randomBytes(32)),
    diff: fakeDiff,
    start: secondOpinionStartUnavailable,
    dirs: createSecondOpinionDirs(dir, () => undefined),
  };
  const hub: IsolationHub = {
    dir, projekt, testdatei, lesefalle, aufrufe, spawns, claudeStand,
    store: undefined as unknown as EventStore,
    sessions: undefined as unknown as SessionManager,
    app: undefined as unknown as FastifyInstance,
    gate: () => {
      throw new Error("noch nicht gestartet");
    },
    token: () => {
      throw new Error("noch nicht gestartet");
    },
    post: () => {
      throw new Error("noch nicht gestartet");
    },
    async quelle() {
      const record = await hub.sessions.create({ adapter: "quelle", project: projekt, workspaceMode: "direct", prompt: FRAGE }, "pixel-9");
      await expect.poll(() => ["idle", "parked"].includes(hub.sessions.get(record.id)?.status ?? ""), { timeout: 10_000 }).toBe(true);
      return hub.sessions.get(record.id)!;
    },
    auftrag: (quelle, adapter) => ({
      requestId: randomUUID(), sourceSessionId: quelle.id, kind: "message", subject: { seq: 2 }, adapter, model: null, blind: false,
      contentHash: sha256Hex(AUSWAHL), actor: "pixel-9", createdAt: new Date().toISOString(),
    }),
    zielVerzeichnis: (requestId) => join(dir, "second-opinion", requestId),
    async zugende(sessionId) {
      await expect.poll(() => ["idle", "error", "interrupted"].includes(hub.sessions.get(sessionId)?.status ?? ""), { timeout: 10_000 }).toBe(true);
    },
    async neuGestartet() {
      await hub.app.close().catch(() => undefined);
      await hub.sessions.shutdown({ keepWorkers: true });
      db = new HubDatabase(join(dir, "hub.db"));
      await starten();
      await hub.sessions.recoverAll();
    },
    async close() {
      await hub.app.close().catch(() => undefined);
      await hub.sessions.shutdown().catch(() => undefined);
      access.stop();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };

  /** Ein Hub-Lauf auf der aktuellen Datenbank: Manager, Freigabe-Warteschlange, App. */
  async function starten(): Promise<void> {
    const gate = hubApprovals(db).approvals;
    hub.store = new EventStore(dir);
    hub.sessions = createSessionManager({
      db, events: hub.store, adapters: registry, workers: runner,
      access: { file: access, command: "hubctl" },
      sessionRules: { enabled: true, settings: new SettingsStore(db) },
      approvals: gate,
      secondOpinion: haefen,
    });
    const tokens = wireIdentity(db).tokens;
    hub.gate = () => gate;
    hub.token = (label) => tokens.issue(label).token;
    hub.app = await createHubApp(hubAppDeps({
      session: hub.sessions, db, tokens, registry, access, approvals: gate, projectRoots: [dir],
      auth: { tokens, enforceTailnetIdentity: false }, store: hub.store,
    }));
    await hub.app.listen({ port: 0, host: "127.0.0.1" });
    hub.post = (token, url, payload) => hub.app.inject({ method: "POST", url, headers: { authorization: `Bearer ${token}` }, payload });
  }
  await starten();
  return hub;
}
