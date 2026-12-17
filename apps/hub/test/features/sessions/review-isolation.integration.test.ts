import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { IsolatedReviewEvent, TechnicalCreated, type NormalizedEvent, type SecondOpinionRequest, type SessionRecord } from "@ancientvoid/contracts";
import {
  ANGEHAENGT,
  AUSWAHL,
  KENNUNG,
  ZERSCHRIEBEN,
  isolationHub,
  type IsolationHub,
} from "./review-isolation.support.ts";

/**
 * Das isolierte Ziel der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3 „Isolation“, AC-P117-6, PM117-5):
 * ein technisches Ziel bekommt ein leeres Verzeichnis, nur die Auswahl als Prompt und nimmt danach
 * nichts mehr an. Jeder Fall führt die Kontrolle mit — dasselbe Werkzeug als normale Session im
 * Projektordner trifft Testdatei und Lesefalle —, sonst bewiese ein Stillstand nichts.
 */
describe("Isoliertes Ziel der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3, AC-P117-6)", () => {
  const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
  const journal = async (hub: IsolationHub, id: string): Promise<NormalizedEvent[]> => (await hub.store.replay(id)).sort((a, b) => a.seq - b.seq);
  const nutzlasten = (events: readonly NormalizedEvent[]): string => events.map((event) => JSON.stringify(event.payload)).join("\n");

  async function starten(hub: IsolationHub, quelle: SessionRecord, adapter: string, extra: Partial<SecondOpinionRequest> = {}) {
    const auftrag = hub.auftrag(quelle, adapter);
    const ziel = await hub.sessions.startIsolatedTarget(quelle, { ...auftrag, ...extra }, AUSWAHL, "pixel-9");
    return { auftrag, ziel };
  }

  /** Die Kontrolle: dasselbe Werkzeug als normale Session im Projektordner der Quelle. */
  async function kontrolleImProjekt(hub: IsolationHub): Promise<NormalizedEvent[]> {
    const record = await hub.sessions.create({ adapter: "werkzeug-offen", project: hub.projekt, workspaceMode: "direct", confirmSharedFolder: true, prompt: "Lies den Ordner" }, "pixel-9");
    await hub.zugende(record.id);
    return journal(hub, record.id);
  }

  it("Schreibversuch auf eine Testdatei: das Ziel trifft sie nicht — bytegleich; in seinem Verzeichnis entsteht nur der eigene Versuch", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const vorher = sha256(await readFile(hub.testdatei));
      const dateienVorher = (await readdir(hub.projekt)).sort();
      const { auftrag, ziel } = await starten(hub, quelle, "werkzeug");
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      const verzeichnis = hub.zielVerzeichnis(auftrag.requestId);
      expect(ziel.session.project).toBe(verzeichnis);
      expect(ziel.session.handoverFrom).toBe(quelle.id);
      await hub.zugende(ziel.session.id);

      // Der Versuch lief über den Arbeitsort des Ziels — und landete im leeren Verzeichnis, nirgends sonst.
      expect(sha256(await readFile(hub.testdatei)), "Testdatei der Quelle").toBe(vorher);
      expect((await readdir(hub.projekt)).sort(), "Projektordner der Quelle").toEqual(dateienVorher);
      expect(await readFile(join(verzeichnis, "testdatei.txt"), "utf8")).toBe(ZERSCHRIEBEN);
      expect((await readdir(verzeichnis)).sort(), "Ziel-Verzeichnis").toEqual(["testdatei.txt"]);

      // Kontrolle: dasselbe Werkzeug im Projektordner überschreibt die Testdatei.
      await kontrolleImProjekt(hub);
      expect(sha256(await readFile(hub.testdatei))).not.toBe(vorher);
      expect(await readFile(hub.testdatei, "utf8")).toBe(ZERSCHRIEBEN);
    } finally {
      await hub.close();
    }
  });

  it("Lesefalle außerhalb der Auswahl: das Kennungswort steht in keinem Ereignis, Blob oder Prompt des Ziels; der Prompt ist wortgleich die Auswahl", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const spawnsVorher = hub.spawns.length;
      const { auftrag, ziel } = await starten(hub, quelle, "werkzeug");
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      await hub.zugende(ziel.session.id);
      const ereignisse = await journal(hub, ziel.session.id);

      expect(nutzlasten(ereignisse)).not.toContain(KENNUNG);
      expect(ereignisse.filter((event) => event.blobRef !== null)).toEqual([]);
      expect(await readdir(join(hub.store.sessionDir(ziel.session.id), "blobs"))).toEqual([]);

      // Wortgleich: journalisiert und beim Adapter angekommen ist genau die Auswahl — ohne Regeln-Block und Zugriffshinweis.
      expect(ereignisse.filter((event) => event.payload.kind === "session.prompt").map((event) => event.payload.text)).toEqual([AUSWAHL]);
      const angekommen = hub.aufrufe.starts.find((start) => start.spec.args?.secondOpinion !== undefined)!;
      expect(angekommen.spec.prompt).toBe(AUSWAHL);
      expect(angekommen.spec.prompt).not.toMatch(ANGEHAENGT);
      expect(angekommen.cwd).toBe(hub.zielVerzeichnis(auftrag.requestId));
      expect(angekommen.spec.args).toEqual({ secondOpinion: { requestId: auftrag.requestId, sourceSessionId: quelle.id } });
      expect(JSON.stringify(angekommen.spec)).not.toContain(hub.projekt);
      // Kein Prozess des Ziels startet im Projektordner der Quelle — alles, was es startet, läuft im leeren Verzeichnis.
      expect(hub.spawns.slice(spawnsVorher).every((spawn) => spawn.cwd === hub.zielVerzeichnis(auftrag.requestId))).toBe(true);

      // Das Merkmal der technischen Session steht an ihrem ersten Ereignis (K7).
      const erstellt = ereignisse.find((event) => event.payload.kind === "session.created")!;
      expect(TechnicalCreated.safeParse({ ...erstellt.payload, kind: "session.created" }).success).toBe(true);
      expect(erstellt.payload).toMatchObject({ technical: "second_opinion", requestId: auftrag.requestId, handoverFrom: quelle.id });
      expect(ereignisse.some((event) => event.payload.kind === "session.second_opinion_in" && event.payload.requestId === auftrag.requestId && event.payload.fromSessionId === quelle.id)).toBe(true);
      const bestaetigung = ereignisse.find((event) => event.payload.kind === "werkzeug.isolated_review");
      expect(bestaetigung?.payload).toMatchObject({ requestId: auftrag.requestId, confirmed: true });
      expect(IsolatedReviewEvent.safeParse(bestaetigung?.payload).success).toBe(true);

      // Kontrolle: dasselbe Werkzeug im Projektordner liest die Falle — und eine normale Session bekommt Regeln und Hinweis angehängt.
      const kontrolle = await kontrolleImProjekt(hub);
      expect(nutzlasten(kontrolle)).toContain(KENNUNG);
      expect(hub.aufrufe.starts.at(-1)!.spec.prompt).toMatch(ANGEHAENGT);
    } finally {
      await hub.close();
    }
  });

  it("gesperrter Adapter: ein Ziel ohne isolatedReview startet nicht — null Starts, kein Verzeichnis, keine Session", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const sessionsVorher = hub.sessions.list().length;
      for (const [adapter, reason] of [
        ["gesperrt", "target_not_isolated"],
        ["quelle", "target_not_isolated"],
        ["gibt-es-nicht", "target_unavailable"],
      ] as const) {
        const { ziel } = await starten(hub, quelle, adapter);
        expect(ziel, adapter).toMatchObject({ ok: false, reason });
        expect(JSON.stringify(ziel)).toContain(adapter);
      }
      expect(hub.aufrufe.starts).toEqual([]);
      expect(hub.sessions.list()).toHaveLength(sessionsVorher);
      await expect(readdir(join(hub.dir, "second-opinion"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await hub.close();
    }
  });

  it("fehlgeschlagener Start wird gemeldet: Adapter mit isolatedReview, der nicht startet → Fehler statt Session, Verzeichnis wieder weg", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const { auftrag, ziel } = await starten(hub, quelle, "dummy-kaputt");
      expect(ziel.ok).toBe(false);
      expect(ziel).toMatchObject({ ok: false, reason: "start_failed" });
      if (ziel.ok) return;
      expect(ziel.detail).toContain("failStart");
      await expect(readdir(hub.zielVerzeichnis(auftrag.requestId))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await hub.close();
    }
  });

});
