/**
 * EPIC-P117 T117.11 — Review-Lebenszyklus der Zweitmeinung (ADR-0155 §3 „Lebenszyklus", Zustandsübergänge,
 * Crashfälle; AC-P117-4, AC-P117-7, PM117-2, PM117-6). Echter Hub, Quelle mit Journal und lauffähigem
 * Fake-Adapter, Ziel-Fake mit steuerbarem Ende, injizierte Uhr und Zeitgeber.
 */
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SecondOpinionEvent } from "@ancientvoid/contracts";
import { ZIELANTWORT, erwarteAuftraege, lebensHub, type LebensHub } from "./review-session.support.ts";

const MENSCH = "pixel-9";
const STEUERUNG_NUR_SOURCE = (hub: LebensHub) => hub.aufrufe.steers.filter((s) => s.adapter === "quelle").length;
const ZIELE = (hub: LebensHub) => hub.aufrufe.starts.filter((id) => id !== "quelle");
const nichtWurdeGesteuert = (ereignisse: Awaited<ReturnType<LebensHub["ereignisse"]>>) =>
  ereignisse.filter((e) => typeof e.payload.kind === "string" && (e.payload.kind.startsWith("session.lead_") || e.payload.kind === "session.handover_out"));
const secondOpinion = (ereignisse: Awaited<ReturnType<LebensHub["ereignisse"]>>, state: string) =>
  SecondOpinionEvent.parse(ereignisse.find((e) => e.payload.kind === "session.second_opinion" && e.payload.state === state)?.payload);

/** Ein Prompt an die Quelle — angenommen heißt Status 2xx und eine Antwort im Journal. */
async function promptAnDieQuelle(hub: LebensHub, quelleId: string, text: string): Promise<void> {
  const vorher = STEUERUNG_NUR_SOURCE(hub);
  const res = await hub.post(hub.token(MENSCH), `/api/sessions/${quelleId}/steer`, { kind: "prompt", text });
  expect([200, 202], res.body).toContain(res.statusCode);
  await expect.poll(() => STEUERUNG_NUR_SOURCE(hub), { timeout: 10_000 }).toBe(vorher + 1);
}

describe("Review-Lebenszyklus der Zweitmeinung (EPIC-P117 T117.11, ADR-0155 §3, AC-P117-4/7)", () => {
  it("Quelle: während der laufenden Zweitmeinung nimmt sie Prompts an — keine Übergabe, kein lead_*-Ereignis; am Ende `fertig` mit lesbarem Ergebnis, das Ziel machte genau einen Zug", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      const s = await hub.senden(hub.token(MENSCH), quelle.id, anfrage);
      expect(s.statusCode, s.body).toBe(202);
      const zielId = (s.json() as { state: string; targetSessionId?: string }).targetSessionId!;
      expect(s.json()).toMatchObject({ state: "gestartet", targetSessionId: zielId });
      expect(secondOpinion(await hub.ereignisse(quelle.id), "gestartet").targetSessionId).toBe(zielId);

      await promptAnDieQuelle(hub, quelle.id, "Und wie bei zwei Sitzungen?");
      expect(await hub.auftraege(quelle.id)).toMatchObject([{ requestId: anfrage.requestId, state: "gestartet" }]);
      expect(nichtWurdeGesteuert(await hub.ereignisse(quelle.id))).toEqual([]);

      hub.steuerung.get("ziel")!.accept();
      const [link] = await erwarteAuftraege(hub, quelle.id, (links) => links[0]?.state === "fertig");
      expect(link.result?.bytes).toBeGreaterThan(0);
      expect(typeof link.result?.blobRef).toBe("string");
      const blob = await hub.get(hub.token(MENSCH), `/api/sessions/${quelle.id}/blobs/${link.result!.blobRef!.replace(/^sha256:/, "")}`);
      expect(blob.statusCode, blob.body).toBe(200);
      expect(blob.body).toContain("ein Index je Sitzung");
      expect(secondOpinion(await hub.ereignisse(quelle.id), "fertig")).toMatchObject({ result: { bytes: link.result!.bytes, seq: expect.any(Number) } });
      // Genau ein Zug: ein Start, kein Steer, ein Zugende am Ziel.
      expect(ZIELE(hub)).toEqual(["ziel"]);
      expect(hub.aufrufe.steers.filter((s) => s.adapter === "ziel")).toEqual([]);
      expect((await hub.ereignisse(zielId)).filter((e) => e.payload.kind === "session.turn_end")).toHaveLength(1);
      expect(nichtWurdeGesteuert(await hub.ereignisse(quelle.id))).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Timeout: das Ziel endet nicht, die Uhr steht auf 11 Minuten → `fehlgeschlagen { timeout }`, Ziel gestoppt (zählender Fake), die Quelle nimmt weiter Prompts an", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      expect((await hub.senden(hub.token(MENSCH), quelle.id, anfrage)).statusCode).toBe(202);
      await promptAnDieQuelle(hub, quelle.id, "Erst mal weiter");
      expect(hub.aufrufe.stops).toEqual([]);
      // Noch nicht fällig: 9 Minuten — der Zeitgeber stellt sich neu.
      hub.now += 9 * 60_000;
      hub.feuertTimers();
      await new Promise((r) => setTimeout(r, 20));
      expect(await hub.auftraege(quelle.id)).toMatchObject([{ state: "gestartet" }]);
      hub.now += 2 * 60_000;
      hub.feuertTimers();
      const [link] = await erwarteAuftraege(hub, quelle.id, (links) => links[0]?.state === "fehlgeschlagen");
      expect(link.reason).toBe("timeout");
      // BUG-0424: `fehlgeschlagen` ist schon getragen, das Ziel wird erst danach stillgelegt — darauf warten.
      await vi.waitFor(() => expect(hub.aufrufe.stops).toContain("ziel"));
      await vi.waitFor(async () => expect((await hub.sessions.get(link.targetSessionId!))?.status).toBe("stopped"));
      await promptAnDieQuelle(hub, quelle.id, "Nach dem Timeout weiter");
    } finally {
      await hub.close();
    }
  });

  it("Verspätetes Ergebnis: Abbruch in `gestartet`, danach liefert das Ziel doch eines → Zustand bleibt `abgebrochen`, `session.second_opinion_late` journalisiert, kein `result`, keine Steuerung der Quelle", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      await hub.senden(hub.token(MENSCH), quelle.id, anfrage);
      const a = await hub.abbrechen(hub.token(MENSCH), quelle.id, anfrage.requestId);
      expect(a.statusCode, a.body).toBe(200);
      expect(a.json()).toMatchObject({ state: "abgebrochen" });
      expect(hub.aufrufe.stops).toContain("ziel");
      const zugriffe = STEUERUNG_NUR_SOURCE(hub);
      const zielId = (a.json() as { targetSessionId: string }).targetSessionId;

      // Nach dem Stopp verwirft der Hub Adapter-Ereignisse („after stop dropped"). Ein Ergebnis, das gleichwohl
      // im Journal des Ziels landet — ein Prozess, der den Stopp überlebte und während der Pause schrieb —, ist
      // verspätet: der Wiederanlauf hält es fest, wirkungslos.
      const letztes = (await hub.ereignisse(zielId)).at(-1)!;
      await hub.store.append(zielId, [{ seq: letztes.seq + 1, ts: new Date(Date.now() + 1000).toISOString(), sessionId: zielId, type: "assistant", summary: "ziel: Antwort", payload: { text: ZIELANTWORT }, blobRef: null }]);
      hub.now += 60_000;
      await hub.neuGestartet();
      const late = (await hub.ereignisse(quelle.id)).find((e) => e.payload.kind === "session.second_opinion_late");
      expect(late?.payload).toMatchObject({ requestId: anfrage.requestId, seq: expect.any(Number), bytes: new TextEncoder().encode(ZIELANTWORT).length });
      const link = (await hub.auftraege(quelle.id))[0]!;
      expect(link.state).toBe("abgebrochen");
      expect(link.result).toBeNull();
      expect(link.late).toBe(1);
      expect(STEUERUNG_NUR_SOURCE(hub)).toBe(zugriffe);
      expect(nichtWurdeGesteuert(await hub.ereignisse(quelle.id))).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Abbruch in `vorbereitet`: Start-Rennen — der Abbruch gewinnt, null Ziel-Starts, kein Verzeichnis", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      let freigeben!: () => void;
      hub.halten = new Promise<void>((loesen) => {
        freigeben = loesen;
      });
      const senden = hub.senden(hub.token(MENSCH), quelle.id, anfrage);
      await erwarteAuftraege(hub, quelle.id, (links) => links[0]?.state === "vorbereitet");
      const a = await hub.abbrechen(hub.token(MENSCH), quelle.id, anfrage.requestId);
      expect(a.statusCode, a.body).toBe(200);
      hub.halten = null;
      freigeben();
      const s = await senden;
      expect(s.statusCode, s.body).toBe(202);
      expect(s.json()).toMatchObject({ state: "abgebrochen" });
      await new Promise((r) => setTimeout(r, 20));
      expect(ZIELE(hub)).toEqual([]);
      expect(await hub.auftraege(quelle.id)).toMatchObject([{ requestId: anfrage.requestId, state: "abgebrochen" }]);
      // Kein Verzeichnis des Auftrags mehr (der Ordner der Ziele bleibt leer oder fehlt).
      await expect(readdir(join(hub.dir, "second-opinion")).catch(() => [])).resolves.toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Start scheitert sicher: ein Ziel, dessen Start meldet, scheitert → `fehlgeschlagen`, die Quelle kann sofort einen neuen Auftrag anlegen", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const kaputt = hub.anfrage(quelle, "ziel-fehler");
      const s = await hub.senden(hub.token(MENSCH), quelle.id, kaputt);
      expect(s.statusCode, s.body).toBe(202);
      expect(s.json()).toMatchObject({ state: "fehlgeschlagen" });
      expect(await hub.auftraege(quelle.id)).toMatchObject([{ requestId: kaputt.requestId, state: "fehlgeschlagen", reason: "start_failed" }]);
      await expect(readdir(join(hub.dir, "second-opinion")).catch(() => [])).resolves.toEqual([]);
      const neu = hub.anfrage(quelle);
      const n = await hub.senden(hub.token(MENSCH), quelle.id, neu);
      expect(n.statusCode, n.body).toBe(202);
      expect(n.json()).toMatchObject({ state: "gestartet" });
    } finally {
      await hub.close();
    }
  });

  it("Isolation unbestätigt: ein Ziel ohne Bestätigung oder mit Verneinung → `fehlgeschlagen { isolation_unconfirmed }`, Ziel gestoppt", async () => {
    const hub = await lebensHub();
    try {
      const stumm = await hub.quelle();
      await hub.senden(hub.token(MENSCH), stumm.id, hub.anfrage(stumm, "ziel-stumm"));
      const [a] = await erwarteAuftraege(hub, stumm.id, (links) => links[0]?.state === "fehlgeschlagen");
      expect(a).toMatchObject({ reason: "isolation_unconfirmed", result: null });
      expect(hub.aufrufe.stops).toContain("ziel-stumm");

      const verneint = await hub.quelle();
      await hub.senden(hub.token(MENSCH), verneint.id, hub.anfrage(verneint, "ziel-verneint"));
      const [b] = await erwarteAuftraege(hub, verneint.id, (links) => links[0]?.state === "fehlgeschlagen");
      expect(b).toMatchObject({ reason: "isolation_unconfirmed" });
      expect(hub.aufrufe.stops).toContain("ziel-verneint");
      expect(hub.sessions.get(b.targetSessionId!)?.status).toBe("stopped");
    } finally {
      await hub.close();
    }
  });

  it("Wiederanlauf: vorbereitet ohne Ziel → abgebrochen; abgebrochen, Ziel lebt noch → Stopp nachgeholt", async () => {
    const hub = await lebensHub({ starter: "fake-nichts" });
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      await hub.senden(hub.token(MENSCH), quelle.id, anfrage);
      expect(await hub.auftraege(quelle.id)).toMatchObject([{ state: "vorbereitet" }]);
      hub.now += 60_000; // ein Neustart kostet Zeit — was älter ist, stammt aus dem toten Lauf
      hub.starter = "leben";
      await hub.neuGestartet();
      const projection = await hub.get(hub.token(MENSCH), `/api/sessions/${quelle.id}/second-opinion`);
      expect(projection.statusCode, projection.body).toBe(200);
      expect((projection.json() as { requests: unknown[] }).requests).toMatchObject([{ requestId: anfrage.requestId, state: "abgebrochen", reason: "hub_restart_before_target" }]);
      const neu = hub.anfrage(quelle);
      expect((await hub.senden(hub.token(MENSCH), quelle.id, neu)).statusCode).toBe(202);

      // Abgebrochen im Journal, das Ziel läuft noch (der Stopp blieb nach einem Absturz aus): der Ausgleich holt ihn nach.
      const link = (await hub.auftraege(quelle.id)).find((l) => l.requestId === neu.requestId)!;
      expect(hub.sessions.get(link.targetSessionId!)?.status).toBe("working");
      const live = hub.sessions.openStopped(quelle.id)!;
      await hub.sessions.emitSystem(live, "session.second_opinion", { requestId: neu.requestId, state: "abgebrochen", targetSessionId: link.targetSessionId });
      // Der nächste Blick auf die Quelle holt den Stopp nach — nur das Ziel, die Quelle nicht.
      expect((await hub.get(hub.token(MENSCH), `/api/sessions/${quelle.id}/second-opinion`)).statusCode).toBe(200);
      expect(hub.aufrufe.stops).toContain("ziel");
      expect(hub.sessions.get(link.targetSessionId!)?.status).toBe("stopped");
    } finally {
      await hub.close();
    }
  });

  it("Wiederanlauf: vorbereitet, Ziel vorhanden → `gestartet` nachgetragen; gestartet, Ziel unterbrochen → `target_interrupted`, null automatische Fortsetzungen; gestartet, Ziel fertig → `fertig` nachgetragen", async () => {
    const hub = await lebensHub({ starter: "fake-ohne-journal" });
    try {
      const gefunden = await hub.quelle();
      await hub.senden(hub.token(MENSCH), gefunden.id, hub.anfrage(gefunden));
      expect(await hub.auftraege(gefunden.id)).toMatchObject([{ state: "vorbereitet" }]);
      hub.now += 60_000;
      hub.starter = "leben";
      await hub.neuGestartet();
      const [link] = await erwarteAuftraege(hub, gefunden.id, (links) => FINAL_STATE(links[0]?.state));
      const folge = (await hub.ereignisse(gefunden.id)).filter((e) => e.payload.kind === "session.second_opinion").map((e) => e.payload.state);
      expect(folge.slice(0, 3)).toEqual(["vorbereitet", "gestartet", "fehlgeschlagen"]);
      expect(link.reason).toBe("target_interrupted");
      // Nie fortgesetzt, sondern freigegeben: das Ziel steht auf `stopped`, ohne einen weiteren Zug bekommen zu haben.
      expect(hub.sessions.get(link.targetSessionId!)?.status).toBe("stopped");
      expect(hub.aufrufe.steers.filter((s) => s.adapter !== "quelle")).toEqual([]);
    } finally {
      await hub.close();
    }
    const fertig = await lebensHub({ starter: "fake-gestartet" });
    try {
      const quelle = await fertig.quelle();
      await fertig.senden(fertig.token(MENSCH), quelle.id, fertig.anfrage(quelle));
      expect(await fertig.auftraege(quelle.id)).toMatchObject([{ state: "gestartet" }]);
      fertig.steuerung.get("ziel")!.accept();
      const zielId = (await fertig.auftraege(quelle.id))[0]!.targetSessionId!;
      await expect.poll(() => fertig.sessions.get(zielId)?.status, { timeout: 10_000 }).toBe("idle");
      fertig.now += 60_000;
      fertig.starter = "leben";
      await fertig.neuGestartet();
      const [link] = await erwarteAuftraege(fertig, quelle.id, (links) => links[0]?.state === "fertig");
      expect(link.result?.blobRef).toMatch(/^sha256:/);
      expect((await fertig.ereignisse(quelle.id)).filter((e) => e.payload.kind === "session.second_opinion").map((e) => e.payload.state)).toEqual(["vorbereitet", "gestartet", "fertig"]);
    } finally {
      await fertig.close();
    }
  });

  it("Lesen: GET liefert die Projektion mit Zuständen; ohne Token 401; Abbruch als Agent 403", async () => {
    const hub = await lebensHub();
    try {
      const quelle = await hub.quelle();
      const anfrage = hub.anfrage(quelle);
      await hub.senden(hub.token(MENSCH), quelle.id, anfrage);
      expect((await hub.get(null, `/api/sessions/${quelle.id}/second-opinion`)).statusCode).toBe(401);
      const agent = await hub.abbrechen(hub.token("agent:mcp"), quelle.id, anfrage.requestId);
      expect(agent.statusCode).toBe(403);
      const res = await hub.get(hub.token(MENSCH), `/api/sessions/${quelle.id}/second-opinion`);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ requests: [{ requestId: anfrage.requestId, state: "gestartet", request: { adapter: "ziel", kind: "message", blind: false }, targetSessionId: expect.any(String), result: null, late: 0 }] });
      // Endzustände: ein zweiter Abbruch ist 409.
      expect((await hub.abbrechen(hub.token(MENSCH), quelle.id, anfrage.requestId)).statusCode).toBe(200);
      expect((await hub.abbrechen(hub.token(MENSCH), quelle.id, anfrage.requestId)).statusCode).toBe(409);
      expect((await hub.abbrechen(hub.token(MENSCH), quelle.id, randomUUID())).statusCode).toBe(404);
    } finally {
      await hub.close();
    }
  });
});

const FINAL_STATE = (state?: string) => state === "fertig" || state === "fehlgeschlagen" || state === "abgebrochen";
