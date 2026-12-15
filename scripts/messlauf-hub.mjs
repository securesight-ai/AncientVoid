#!/usr/bin/env node
/**
 * Messlauf-Hub (EPIC-P112 T112.117): Start, Anfragen und Stopp des Hubs für die Mess- und
 * Lastskripte (K1/K2/K8). Gestartet wird wie in `apps/hub/src/main.ts`: eine Wegwerf-Config über
 * `ANCIENTVOID_CONFIG` (das Einzige, was `bootRuntime()` aus der Umgebung liest — Datadir, Port und
 * Adapter stehen in dieser Datei), dann `wireHub()` und `startAll()`, am Ende `stopAll()`. Von
 * `apps/hub/src/composition/` importiert diese Datei nur `wireHub`, `startAll` und `stopAll`.
 *
 * Gerätetoken: `hubctl token issue <label> --db <datadir>/hub.db` vor dem Boot. Das ist der
 * vorgesehene Weg für einen frischen Hub (Kopf von `apps/hubctl/src/cli.ts`): `POST /api/tokens`
 * verlangt schon ein Token, einen Start-Token in der Config gibt es nicht. So beginnt auch der
 * E2E-Hub (`e2e/support/hub.ts`) und `messlauf-p7`/`messlauf-stt`.
 *
 * Adapter: der Dummy ist nicht eingebaut (`composition/workers.ts`, `BUILTIN_ADAPTERS` ist leer).
 * Er wird wie jeder Provider in `adapters` der Config eingetragen, samt `eventsPerSecond`,
 * `autoStopAfterEvents` und `giantEvery` — die liest er nur aus dieser Factory-Config
 * (`createAdapter(config)`), nicht aus dem Session-Start. Eine Rate je Session gibt es nicht.
 *
 * Der Wegwerf-Hub fasst nichts Echtes an: eigenes Datadir, nur Loopback, Prozess-Runner statt
 * tmux; was sonst auf Daten des Nutzers zeigt (Zugangsdatei, Zugangs-Wächter, Broker, die
 * Discovery-Quellen samt `claude`-CLI, cliamp, glab, yt-dlp), liegt im Wegwerf-Verzeichnis oder ist aus.
 *
 * Skripte schließen ihren Browser über `hub.onStop(...)` und rufen `hub.stop()` in `finally` auf;
 * SIGINT/SIGTERM räumen denselben Weg. Danach enden sie mit `process.exit(code)` — nach `stopAll()`
 * kann der Prozess von selbst weiterlaufen, `main.ts` ruft deshalb ebenfalls `process.exit` auf.
 *
 *   node scripts/messlauf-hub.mjs [--port N]   Startprobe: Hub mit Dummy-Adapter, eine Session, Stopp
 */
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { wireHub } from "../apps/hub/src/composition/hub.ts";
import { startAll, stopAll } from "../apps/hub/src/composition/lifecycle.ts";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TMP_PREFIX = "ancientvoid-messlauf-";
/** Frist für den Stopp: kommt er nicht zurück, wird trotzdem entfernt und gemeldet. */
const STOP_FRIST_MS = 10_000;
const BOOT_ATTEMPTS = 3;
const EVENT_PAGE = 2000; // Obergrenze von GET /api/sessions/:id/events

const message = (err) => (err instanceof Error ? err.message : String(err));

function freePort() {
  return new Promise((ok, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });
}

function issueToken(label, dbPath) {
  const out = execFileSync(process.execPath, [join(repoRoot, "apps/hubctl/src/cli.ts"), "token", "issue", label, "--db", dbPath], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const token = out
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("token for"));
  if (!token) throw new Error(`hubctl token issue gab kein Token:\n${out}`);
  return token;
}

/** HTTP wie hubctl: node:http ohne Keep-alive — Node 26s fetch hängt an wiederverwendeten Sockets. */
function call(origin, path, { method, body, token } = {}) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request(
      `${origin}${path}`,
      {
        method: method ?? (payload === undefined ? "GET" : "POST"),
        agent: false,
        headers: {
          authorization: `Bearer ${token}`,
          ...(payload === undefined ? {} : { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => ok({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : null }));
      },
    );
    req.on("error", fail);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

async function boot(root, { label, adapters, port, pwaDir, config: extra }) {
  const dataDir = join(root, "data");
  const projectsDir = join(root, "projects");
  const project = join(projectsDir, "messlauf");
  await mkdir(project, { recursive: true });
  await mkdir(join(root, "claude", "projects"), { recursive: true });
  // Ein gültiger, leerer opencode-Store (wie beim E2E-Hub): die Quelle läuft, ohne Sitzungen dieses Rechners zu lesen.
  const opencode = new DatabaseSync(join(root, "opencode.db"));
  opencode.exec("CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, directory TEXT, parent_id TEXT, title TEXT, time_created INTEGER, time_updated INTEGER)");
  opencode.close();

  const token = issueToken(label, join(dataDir, "hub.db"));
  if (port === undefined) port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const configPath = join(root, "hub.config.json");
  await writeFile(
    configPath,
    JSON.stringify(
      {
        dataDir,
        server: { host: "127.0.0.1", port, ...(pwaDir ? { pwaDir: resolve(pwaDir) } : {}) },
        workerRunner: "process",
        projectRoots: [projectsDir],
        secretsFile: join(root, "secrets.env"),
        accessWatch: { enabled: false },
        broker: { configDir: join(root, "broker"), socket: join(root, "broker.sock") },
        discovery: {
          claudeDir: join(root, "claude"),
          claudeCommand: join(root, "kein-claude"),
          cursorUserDir: join(root, "cursor"),
          opencodeDataDir: root,
          piDir: join(root, "pi"),
          ompDir: join(root, "omp"),
          makiDir: join(root, "maki"),
          codexDir: join(root, "codex"),
          hermesDir: join(root, "hermes"),
          copilotDir: join(root, "copilot"),
        },
        player: { enabled: false },
        forge: { gitlab: { command: join(root, "kein-glab") } },
        media: { ytDlp: join(root, "kein-yt-dlp") },
        adapters,
        ...extra,
      },
      null,
      2,
    ),
  );

  // `bootRuntime()` liest die Config hier; ANCIENTVOID_EXPOSE würde den Mess-Hub auf 0.0.0.0 binden.
  const previous = { config: process.env.ANCIENTVOID_CONFIG, expose: process.env.ANCIENTVOID_EXPOSE };
  process.env.ANCIENTVOID_CONFIG = configPath;
  delete process.env.ANCIENTVOID_EXPOSE;
  let hub;
  try {
    hub = await wireHub();
    await startAll(hub.startup);
  } catch (err) {
    if (hub) await stopAll(hub.shutdown).catch(() => undefined);
    throw err;
  } finally {
    if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
    else process.env.ANCIENTVOID_CONFIG = previous.config;
    if (previous.expose !== undefined) process.env.ANCIENTVOID_EXPOSE = previous.expose;
  }

  /** Letzte Instanz bei abruptem Ende (Absturz, fremdes process.exit): kein Datadir bleibt liegen. */
  const onExit = () => {
    try {
      rmSync(root, { recursive: true, force: true });
    } catch {
      // offen (Windows) — scripts/sweep-test-temp.mjs räumt das Präfix nach einem Tag
    }
  };
  process.on("exit", onExit);

  const cleanups = [];
  const onSignal = (signal) => void stop().then(() => process.exit(signal === "SIGINT" ? 130 : 143));
  let stopping;
  async function stopOnce() {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    let settled = false;
    const timer = setTimeout(() => console.error(`[messlauf-hub] Stopp nicht innerhalb von ${STOP_FRIST_MS} ms — der Rest endet mit dem Prozess`), STOP_FRIST_MS);
    try {
      await Promise.race([
        (async () => {
          for (const cleanup of cleanups.reverse()) await cleanup().catch((err) => console.error(`[messlauf-hub] Aufräumen fehlgeschlagen — ${message(err)}`));
          await stopAll(hub.shutdown);
          settled = true;
        })(),
        new Promise((done) => setTimeout(done, STOP_FRIST_MS)),
      ]);
    } catch (err) {
      console.error(`[messlauf-hub] Fehler beim Stopp — ${message(err)}`);
    } finally {
      clearTimeout(timer);
    }
    if (!settled) console.error(`[messlauf-hub] Stopp nicht innerhalb von ${STOP_FRIST_MS} ms — der Rest endet mit dem Prozess`);
    await rm(root, { recursive: true, force: true });
    process.off("exit", onExit);
  }
  const stop = () => (stopping ??= stopOnce());
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  const api = (path, init = {}) => call(origin, path, { ...init, token: init.token ?? token });
  const events = async (sessionId, afterSeq = 0) =>
    (await api(`/api/sessions/${sessionId}/events?afterSeq=${afterSeq}&limit=${EVENT_PAGE}`)).body;
  return {
    root,
    dataDir,
    configPath,
    /** Ordner ohne Git innerhalb von `projectRoots` — der Arbeitsort der Mess-Sitzungen. */
    project,
    port,
    origin,
    token,
    api,
    /** Sitzung über die API anlegen, wie die PWA es tut; wirft bei jedem anderen Status als 201. */
    async createSession(spec) {
      const res = await api("/api/sessions", { body: { project, ...spec } });
      if (res.status !== 201 || !res.body?.id) throw new Error(`Sitzung nicht angelegt: ${res.status} ${JSON.stringify(res.body)}`);
      return res.body;
    },
    /** Eine Seite des Ereignisstroms. */
    events,
    /** Der ganze Strom ab `afterSeq`, seitenweise. */
    async allEvents(sessionId, afterSeq = 0) {
      const out = [];
      for (;;) {
        const page = await events(sessionId, afterSeq);
        out.push(...page);
        if (page.length < EVENT_PAGE) return out;
        afterSeq = page[page.length - 1].seq;
      }
    },
    /** Aufräumen vor dem Hub-Stopp (z. B. Browser schließen) — in umgekehrter Reihenfolge, auch bei SIGINT/SIGTERM. */
    onStop(fn) {
      cleanups.push(fn);
    },
    stop,
  };
}

/**
 * Startet einen Mess-Hub: { origin, port, token, project, api, createSession, events, allEvents, onStop, stop }.
 * Ohne `port` nimmt der Hub einen freien Loopback-Port; ist der zwischen Wahl und `listen` schon
 * genommen, startet er neu (höchstens dreimal). Ein angegebener Port ist Vertrag (K1: die
 * WebAuthn-Origin) — ist er belegt, schlägt der Start an.
 */
export async function startMesslaufHub({ label = "messlauf", adapters = [], port, pwaDir, config = {} } = {}) {
  for (let attempt = 1; ; attempt++) {
    const root = await mkdtemp(join(tmpdir(), TMP_PREFIX));
    try {
      return await boot(root, { label, adapters, port, pwaDir, config });
    } catch (err) {
      await rm(root, { recursive: true, force: true });
      if (err?.code !== "EADDRINUSE") throw err;
      if (port !== undefined || attempt >= BOOT_ATTEMPTS) throw new Error(`Port ${port} ist belegt — ein anderer Hub?`, { cause: err });
      console.error(`[messlauf-hub] freier Port war beim Start schon belegt — neuer Versuch (${attempt}/${BOOT_ATTEMPTS})`);
    }
  }
}

/** Die Startprobe als Kommando: Hub mit Dummy-Adapter (20 ev/s), eine Session, zehn Ereignisse, Stopp. */
async function probe() {
  const args = process.argv.slice(2);
  const portAt = args.indexOf("--port");
  const port = portAt >= 0 ? Number(args[portAt + 1]) : undefined;
  const hub = await startMesslaufHub({
    adapters: [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: { eventsPerSecond: 20, autoStopAfterEvents: 0, giantEvery: 0 } }],
    ...(portAt >= 0 ? { port } : {}),
  });
  try {
    const health = (await hub.api("/api/health")).body;
    const record = await hub.createSession({ adapter: "dummy" });
    let events = [];
    for (const deadline = Date.now() + 10_000; events.length < 10 && Date.now() < deadline; await new Promise((done) => setTimeout(done, 100))) {
      events = await hub.allEvents(record.id);
    }
    console.log(`messlauf-hub: ok ${hub.origin} adapter=${health.adapters.map((a) => `${a.id}@${a.version}`).join(",")} events=${events.length} root=${hub.root}`);
    if (events.length < 10) throw new Error(`nur ${events.length} Ereignisse — der Dummy-Adapter liefert nicht`);
  } finally {
    await hub.stop();
  }
}

// Nur als Kommando (`node scripts/messlauf-hub.mjs`), nicht beim Import — wie hubctl.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  probe()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`messlauf-hub: ${message(err)}`);
      process.exit(1);
    });
}
