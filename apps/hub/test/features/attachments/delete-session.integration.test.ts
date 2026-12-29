import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRIDGE_TOKEN_PREFIX, basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, snapshotArtifact } from "../../../src/composition/artifacts.ts";
import { createAttachmentsFeature } from "../../../src/features/attachments/index.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import type { AttachmentApi } from "../../../src/features/attachments/application/api.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../../test/support/session-manager.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";

/**
 * BUG-0383: Das Löschen einer Session ließ Zeilen in `attachments` und die Dateien unter
 * `<dataDir>/attachments/<sha>[.txt]` zurück; der Start räumt die Reste, die so entstanden sind.
 */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");

const adapter: Adapter = {
  id: "rec",
  version: "0.0.1",
  capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native", features: basicFeatures() }),
  async start(_spec, ctx) {
    return { sessionId: ctx.sessionId };
  },
  async steer() {
    return { ok: true };
  },
  async status() {
    return { state: "healthy" };
  },
  async stop() {},
  async recover(sessionId) {
    return { sessionId };
  },
};

describe("BUG-0383: Session löschen räumt Anhänge", () => {
  let dir: string;
  let db: HubDatabase;
  let attachments: AttachmentApi;
  let sessions: SessionManager;
  let tokens: ReturnType<typeof wireIdentity>["tokens"];

  const zeilen = (sessionId: string | null) =>
    (db.prepare("SELECT id FROM attachments WHERE session_id IS ?").all(sessionId) as unknown as { id: string }[]).map((row) => row.id);
  const vorliegen = (id: string) => [attachments.pathOf(id), `${attachments.pathOf(id)}.txt`].map((path) => existsSync(path));

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-bug-0383-"));
    db = new HubDatabase(":memory:");
    tokens = wireIdentity(db).tokens;
    const registry = new AdapterRegistry();
    registry.register("rec", () => adapter, {});
    attachments = createAttachmentsFeature({ db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }}).api;
    sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      tokens,
      artifacts: { collect: collectArtifacts, snapshot: (input) => snapshotArtifact({ attachments, ...input }), purgeSession: (id) => attachments.deleteSession(id) },
    });
  });

  afterEach(async () => {
    await sessions.shutdown();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function sichern(sessionId: string, path: string): Promise<string> {
    const record = await attachments.save(Buffer.concat([PNG, Buffer.from(path)]), "chart.png", "image/png", { origin: "agent", sessionId, path, extract: false });
    await attachments.settled(record.id);
    // Die Auslese-Datei liegt neben der Datei — hier von Hand, weil die PNG keinen Text ergibt.
    writeFileSync(`${attachments.pathOf(record.id)}.txt`, "Text");
    return record.id;
  }

  it("nimmt Zeile, Datei und .txt mit", async () => {
    const session = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct" });
    const id = await sichern(session.id, "output/chart.png");
    expect(zeilen(session.id)).toEqual([id]);
    expect(vorliegen(id)).toEqual([true, true]);

    expect(await sessions.stop(session.id)).toEqual({ ok: true });
    const geloescht = await sessions.delete(session.id);
    expect(geloescht, JSON.stringify(sessions.get(session.id))).toEqual({ ok: true });

    expect(zeilen(session.id)).toEqual([]);
    expect(attachments.get(id)).toBeUndefined();
    expect(vorliegen(id)).toEqual([false, false]);
  });

  it("nimmt einen gebrauchten Nutzer-Upload mit der Sitzung mit (BUG-0383, Folge)", async () => {
    const session = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct" });
    // Wie die Chat-Fläche: erst hochladen — da gibt es die Sitzung noch gar nicht — und dann gebrauchen.
    const upload = await attachments.save(Buffer.from("Ein Bild vom Garten\n"), "notiz.txt", "text/plain");
    await attachments.settled(upload.id);
    expect(attachments.get(upload.id)?.id).toBe(upload.id);
    expect(await attachments.bind([upload.id], session.id)).toBe(1);

    // Gebraucht ist gebraucht: eine andere Sitzung hängt den Anhang nicht um.
    const zweite = join(dir, "zweiter-ordner");
    mkdirSync(zweite);
    const andere = await sessions.create({ adapter: "rec", project: zweite, workspaceMode: "direct" });
    expect(await attachments.bind([upload.id], andere.id)).toBe(0);

    expect(await sessions.stop(session.id)).toEqual({ ok: true });
    expect(await sessions.delete(session.id)).toEqual({ ok: true });
    expect(attachments.get(upload.id)).toBeUndefined();
    expect(existsSync(attachments.pathOf(upload.id))).toBe(false);
  });

  it("BUG-0384: widerruft das Bridge-Token der Session", async () => {
    const session = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct" });
    const andere = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", confirmSharedFolder: true });
    // Label wie createPermissionBridge es erzeugt; hier ohne Bridge-Aufbau, als wäre sie nie sauber abgebaut worden.
    tokens.issue(`${BRIDGE_TOKEN_PREFIX}${session.id}`);
    tokens.issue(`${BRIDGE_TOKEN_PREFIX}${andere.id}`);
    const labels = () => tokens.list().map((t) => t.label);

    expect(await sessions.stop(session.id)).toEqual({ ok: true });
    expect(await sessions.delete(session.id)).toEqual({ ok: true });

    expect(labels()).not.toContain(`${BRIDGE_TOKEN_PREFIX}${session.id}`);
    expect(labels()).toContain(`${BRIDGE_TOKEN_PREFIX}${andere.id}`);
  });

  it("Start-Aufruf: Rest ohne Session weg, Zeile mit lebender Session und Nutzer-Upload bleiben", async () => {
    const session = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct" });
    const lebend = await sichern(session.id, "output/lebend.png");
    const reste = await Promise.all([sichern("fort-1", "output/a.png"), sichern("fort-2", "output/b.png")]);
    const upload = await attachments.save(Buffer.from("npm run build\n"), "notiz.txt", "text/plain");
    await attachments.settled(upload.id);

    expect(await attachments.purgeOrphans()).toEqual({ rows: reste.length });

    expect(reste.flatMap((id) => vorliegen(id))).toEqual([false, false, false, false]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM attachments").get()).toEqual({ n: 2 });
    expect(vorliegen(lebend)).toEqual([true, true]);
    expect(attachments.get(upload.id)?.id).toBe(upload.id);
    expect(existsSync(attachments.pathOf(upload.id))).toBe(true);
    expect(await attachments.purgeOrphans()).toEqual({ rows: 0 });
  });
});
