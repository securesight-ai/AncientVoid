/**
 * BUG-0374 — Stopp-Reihenfolge der echten Composition (`wireHub`): Die App schließt vor der
 * Datenbank. Am 10.12.2026 schloss der Hub die DB bei offenen Tail-Sockets; der Widerrufs-Check
 * (2 s) traf die geschlossene DB und beendete den Hub mit Exit 1.
 * BUG-0398 — derselbe Stopp mit einer laufenden Session: sie wird gestoppt, der EventStore gespült,
 * erst danach schließt die DB.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startAll, stopAll } from "../src/composition/lifecycle.ts";
import { wireHub } from "../src/composition/hub.ts";
import { HubDatabase } from "../src/composition/db.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";

/** Das Minimum, das `wireHub` aufbaut: alles im Temporärverzeichnis, nichts vom Rechner. */
async function writeConfig(dir: string, adapters: unknown[] = []): Promise<string> {
  await mkdir(join(dir, "projects"));
  const config = {
    dataDir: join(dir, "data"),
    secretsFile: join(dir, "secrets.env"),
    accessWatch: { enabled: false, home: join(dir, "home") },
    broker: { configDir: join(dir, "broker"), socket: join(dir, "broker.sock") },
    workerRunner: "process",
    projectRoots: [join(dir, "projects")],
    autoResumeInterrupted: false,
    adapters,
    loops: [],
    server: { host: "127.0.0.1", port: 0 },
  };
  const path = join(dir, "hub.config.json");
  await writeFile(path, JSON.stringify(config, null, 2));
  return path;
}

/** Ein Geräte-Token gegen die DB dieses Hubs — wie `hubctl token issue` vor dem Boot. */
async function issueToken(dataDir: string): Promise<string> {
  await mkdir(dataDir, { recursive: true });
  const db = new HubDatabase(join(dataDir, "hub.db"));
  try {
    return wireIdentity(db).tokens.issue("stopp-test").token;
  } finally {
    db.close();
  }
}

describe("Composition — Stopp-Reihenfolge (BUG-0374)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stopAll schließt die App, bevor die Datenbank schließt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-stopp-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir);
    try {
      const hub = await wireHub();
      try {
        const reihenfolge = [...hub.shutdown].reverse().map((step) => step.name);
        expect(reihenfolge).toContain("http");
        expect(reihenfolge.indexOf("http")).toBeLessThan(reihenfolge.indexOf("db"));
      } finally {
        await stopAll(hub.shutdown);
      }
    } finally {
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 60_000);

  it("mit einer laufenden Session: stopAll stoppt sie, spült den EventStore und schließt erst dann die Datenbank (BUG-0398)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-stopp-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    const token = await issueToken(join(dir, "data"));
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir, [
      { id: "dummy", module: "@ancientvoid/adapter-dummy", config: { autoStopAfterEvents: 3 } },
    ]);
    const flush = vi.spyOn(EventStore.prototype, "flush");
    const close = vi.spyOn(HubDatabase.prototype, "close");
    try {
      const hub = await wireHub();
      await startAll(hub.startup);
      const created = await hub.app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${token}` },
        payload: { project: join(dir, "projects"), adapter: "dummy", prompt: "hallo Stopp" },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;

      await stopAll(hub.shutdown);

      // Die Session ist gestoppt — im Ereignisstrom (K7) und im Index.
      const events = await readFile(join(dir, "data", "sessions", id, "events.jsonl"), "utf8");
      expect(events).toContain('"kind":"session.stopped"');
      const readonly = new DatabaseSync(join(dir, "data", "hub.db"), { readOnly: true });
      try {
        expect(readonly.prepare("SELECT status FROM sessions WHERE id = ?").get(id)).toMatchObject({ status: "stopped" });
      } finally {
        readonly.close();
      }
      // Gespült, dann die DB zu — in dieser Reihenfolge.
      expect(flush).toHaveBeenCalled();
      expect(close).toHaveBeenCalledOnce();
      expect(Math.max(...flush.mock.invocationCallOrder)).toBeLessThan(Math.min(...close.mock.invocationCallOrder));
    } finally {
      flush.mockRestore();
      close.mockRestore();
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 60_000);

  it("ein laufender Befehl endet mit dem Hub, samt Kindprozess, und steht als gestoppt im Ereignisstrom (BUG-0494)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-stopp-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    const token = await issueToken(join(dir, "data"));
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir, [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: {} }]);
    const pidDatei = join(dir, "pids");
    let pids: number[] = [];
    try {
      const hub = await wireHub();
      await startAll(hub.startup);
      const headers = { authorization: `Bearer ${token}` };
      const created = await hub.app.inject({ method: "POST", url: "/api/sessions", headers, payload: { project: join(dir, "projects"), adapter: "dummy" } });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const command = `sleep 60 & echo "$$ $!" > '${pidDatei}'; wait`;
      const started = await hub.app.inject({ method: "POST", url: `/api/sessions/${id}/shell`, headers, payload: { command } });
      expect(started.statusCode).toBe(202);
      await expect.poll(async () => (await readFile(pidDatei, "utf8").catch(() => "")).trim()).toMatch(/^\d+ \d+$/);
      pids = (await readFile(pidDatei, "utf8")).trim().split(" ").map(Number);

      await stopAll(hub.shutdown);

      await expect.poll(() => pids.filter(lebt)).toEqual([]);
      const events = await readFile(join(dir, "data", "sessions", id, "events.jsonl"), "utf8");
      const ergebnis = events.split("\n").find((line) => line.includes('"kind":"shell.result"'));
      expect(ergebnis).toContain('"status":"stopped"');
    } finally {
      for (const pid of pids.filter(lebt)) process.kill(pid, "SIGKILL");
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 60_000);

  it.each([
    ["Archivieren", "POST", "/archive", { archived: true }],
    ["Löschen", "DELETE", "", undefined],
  ] as const)("%s einer Session beendet ihren laufenden Befehl (BUG-0494)", async (_was, method, pfad, payload) => {
    const dir = await mkdtemp(join(tmpdir(), "av-stopp-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    const token = await issueToken(join(dir, "data"));
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir, [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: {} }]);
    const pidDatei = join(dir, "pid");
    let pid = 0;
    try {
      const hub = await wireHub();
      await startAll(hub.startup);
      try {
        const headers = { authorization: `Bearer ${token}` };
        const created = await hub.app.inject({ method: "POST", url: "/api/sessions", headers, payload: { project: join(dir, "projects"), adapter: "dummy" } });
        const id = (created.json() as { id: string }).id;
        await hub.app.inject({ method: "POST", url: `/api/sessions/${id}/shell`, headers, payload: { command: `echo $$ > '${pidDatei}'; exec sleep 60` } });
        await expect.poll(async () => (await readFile(pidDatei, "utf8").catch(() => "")).trim()).toMatch(/^\d+$/);
        pid = Number(await readFile(pidDatei, "utf8"));
        expect((await hub.app.inject({ method: "POST", url: `/api/sessions/${id}/stop`, headers, payload: {} })).statusCode).toBe(200);
        // Die Session anzuhalten lässt den Befehl laufen (ein Dev-Server soll das überstehen).
        expect(lebt(pid)).toBe(true);

        const antwort = await hub.app.inject({ method, url: `/api/sessions/${id}${pfad}`, headers, ...(payload ? { payload } : {}) });
        expect(antwort.statusCode).toBeLessThan(300);
        await expect.poll(() => lebt(pid)).toBe(false);
        if (method === "POST") {
          const events = await readFile(join(dir, "data", "sessions", id, "events.jsonl"), "utf8");
          expect(events).toContain('"status":"stopped"');
        }
      } finally {
        await stopAll(hub.shutdown);
      }
    } finally {
      if (pid && lebt(pid)) process.kill(pid, "SIGKILL");
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 60_000);
});

function lebt(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
