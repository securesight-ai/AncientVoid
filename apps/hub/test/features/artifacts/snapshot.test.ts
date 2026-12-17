import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, MAX_ATTACHMENT_BYTES, type Adapter, type NormalizedEvent } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, snapshotArtifact, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import { createAttachmentsFeature, defaultAttachmentsIo } from "../../../src/features/attachments/index.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

/**
 * EPIC-P92 T92.7 (ADR-0130): Dauerhaft wird, was benannt wurde. Der Hub sichert benannte
 * Ergebnisse nach dem Zug automatisch, Menschen auf Zuruf (saveArtifact), Agenten über die
 * Freigabe — und journalisiert beides, auch bei beendeter Session (K7).
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const kindOf = (e: NormalizedEvent): unknown => (e.payload as { kind?: unknown }).kind;

function schreiberAdapter(): Adapter {
  return {
    id: "schreiber",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      ctx.turn?.("working");
      mkdirSync(join(ctx.workdir, "output"), { recursive: true });
      writeFileSync(join(ctx.workdir, "output/chart.png"), PNG);
      writeFileSync(join(ctx.workdir, "output/zweites.png"), PNG);
      writeFileSync(join(ctx.workdir, "output/drittes.png"), PNG);
      // Bewusst gespaltet — check-secrets darf den Test-Fake nicht finden (Vorbild scripts/check-secrets.test.mjs)
      writeFileSync(join(ctx.workdir, "output/site.pem"), "-----BEGIN PRIVATE " + "KEY-----\n");
      ctx.emit({ type: "assistant", summary: "Fertig", payload: { text: "Siehe [Chart](output/chart.png) und [Schlüssel](output/site.pem)." } });
      ctx.turn?.("idle");
      return { sessionId: ctx.sessionId };
    },
    async steer(_h, input, ctx) {
      if (input.kind === "prompt") {
        ctx.turn?.("working");
        writeFileSync(join(ctx.workdir, "output/drittes.png"), PNG);
        ctx.emit({ type: "assistant", summary: "Fertig", payload: { text: "Fertig." } });
        ctx.turn?.("idle");
      }
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

async function bis<T>(holen: () => T | undefined | Promise<T | undefined>, was: string): Promise<T> {
  const ende = Date.now() + 5000;
  for (;;) {
    const wert = await holen();
    if (wert !== undefined) return wert;
    if (Date.now() > ende) throw new Error(`Timeout: ${was}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("Snapshots: Dauerhaft wird, was benannt wurde (EPIC-P92 T92.7)", () => {
  it("snapshotArtifact: sichert mit Herkunft, lässt Schlüsseldateien, Flucht und zu große Dateien draußen", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-p92-snap-"));
    const db = new HubDatabase(":memory:");
    const attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }, io: defaultAttachmentsIo() }).api;
    try {
      mkdirSync(join(dir, "output"), { recursive: true });
      writeFileSync(join(dir, "output/chart.png"), PNG);
      writeFileSync(join(dir, "output/.env"), "TOKEN=geheim\n");
      writeFileSync(join(dir, "output/id_ed25519"), "-----BEGIN OPENSSH PRIVATE KEY-----\n");
      writeFileSync(join(dir, "big.bin"), Buffer.alloc(MAX_ATTACHMENT_BYTES + 1));
      const ok = await snapshotArtifact({ attachments, sessionId: "s1", root: dir, path: "output/chart.png" });
      expect("attachmentId" in ok && ok.attachmentId).toMatch(/^[a-f0-9]{64}$/);
      const satz = attachments.get((ok as { attachmentId: string }).attachmentId)!;
      expect(satz).toMatchObject({ name: "chart.png", origin: "agent", source: { sessionId: "s1", path: "output/chart.png" }, extraction: { status: "none" } });
      // Kein OCR neben der Datei, keine Auslese-Datei.
      expect(existsSync(`${attachments.pathOf(satz.id)}.txt`)).toBe(false);
      for (const pfad of ["output/.env", "output/id_ed25519", "output/zertifikat.pem", "credentials.json"]) {
        expect(await snapshotArtifact({ attachments, sessionId: "s1", root: dir, path: pfad }), pfad).toMatchObject({ error: "secret" });
      }
      expect(await snapshotArtifact({ attachments, sessionId: "s1", root: dir, path: "../../etc/passwd" })).toMatchObject({ error: "missing" });
      expect(await snapshotArtifact({ attachments, sessionId: "s1", root: dir, path: "output/weg.png" })).toMatchObject({ error: "missing" });
      expect(await snapshotArtifact({ attachments, sessionId: "s1", root: dir, path: "big.bin" })).toMatchObject({ error: "too_large" });
    } finally {
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("der Hub sichert Benanntes nach dem Zug, nennt den Grund bei Schlüsseldateien, sichert auf Zuruf — auch nach Session-Ende", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-p92-snap-hub-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("schreiber", () => schreiberAdapter(), {});
    const attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }, io: defaultAttachmentsIo() }).api;
    const sessions = createSessionManager({
      db,
      events: store,
      adapters: registry,
      workers: new ProcessRunner(),
      artifactHelpers: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
      artifacts: {
        collect: collectArtifacts,
        snapshot: (input) => snapshotArtifact({ attachments, ...input }),
      },
    });
    try {
      const projekt = join(dir, "projekt");
      await mkdir(projekt, { recursive: true });
      const record = await sessions.create({ adapter: "schreiber", project: projekt, prompt: "Erstell mir ein Chart" });
      const ereignisse = async (): Promise<NormalizedEvent[]> => store.tail(record.id, 0, 1000);

      const gespeichert = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved"), "session.artifact_saved");
      expect(gespeichert.payload).toMatchObject({ kind: "session.artifact_saved", path: "output/chart.png" });
      const id = (gespeichert.payload as { attachmentId: string }).attachmentId;
      expect(attachments.get(id)).toMatchObject({ origin: "agent", source: { sessionId: record.id, path: "output/chart.png" } });
      // Das Ereignis davor nennt die Ergebnisse; der Verweis trägt die Id noch nicht (Folgereignis rüstet auf).
      const artefakt = (await ereignisse()).find((e) => kindOf(e) === "session.artifacts");
      expect(artefakt?.seq).toBeLessThan(gespeichert.seq);

      const fehler = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_save_failed"), "session.artifact_save_failed");
      expect(fehler.payload).toMatchObject({ path: "output/site.pem", reason: "secret" });

      // Nur Benanntes wird automatisch gesichert; die anderen Dateien warten auf den Menschen.

      // Auf Zuruf: innerhalb des Arbeitsordners ja, außerhalb nein.
      expect(await sessions.saveArtifact(record.id, "/etc/passwd", "pixel")).toMatchObject({ ok: false });
      expect(await sessions.saveArtifact(record.id, "output/../projekt/x", "pixel")).toMatchObject({ ok: false });
      const aufZuruf = await sessions.saveArtifact(record.id, "output/zweites.png", "pixel");
      expect(aufZuruf).toMatchObject({ ok: true });
      const aufZurufEvent = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved" && (e.payload as { path: string }).path === "output/zweites.png"), "artifact_saved zweites");
      expect(aufZurufEvent.payload).toMatchObject({ attachmentId: (aufZuruf as { attachmentId: string }).attachmentId, actor: "pixel" });

      // Session beendet: trotzdem journalisiert, Seq läuft weiter (K7) — die Karte sieht den Stand.
      await sessions.shutdown();
      const vorher = (await ereignisse()).at(-1)!.seq;
      const kalt = await sessions.saveArtifact(record.id, "output/drittes.png");
      expect(kalt.ok).toBe(true);
      const journal = await store.replay(record.id);
      expect(journal.at(-1)).toMatchObject({ seq: vorher + 1, type: "system", payload: { kind: "session.artifact_saved", path: "output/drittes.png" } });
    } finally {
      await sessions.shutdown().catch(() => undefined);
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
