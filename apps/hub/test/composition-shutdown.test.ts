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
});
