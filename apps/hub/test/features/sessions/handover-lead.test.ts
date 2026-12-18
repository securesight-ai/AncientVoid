import { describe, expect, it } from "vitest";
import type { LeadProjection } from "../../../src/features/sessions/domain/session-links.ts";
import { busyRefusal, leadTargetRefusal } from "../../../src/features/sessions/application/handover-lead.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { LEAD_REQUEST_ID, leadSetup, type LeadRig } from "./handover-lead.support.ts";

/** EPIC-P117 T117.13: HTTP des manuellen Führungswechsels (ADR-0155 §4) — dasselbe Route, Programm `lead`. */
describe("POST /api/sessions/:id/handover — Programm lead (EPIC-P117 T117.13)", () => {
  /** Ein echter Hub auf dem Gerüst; `post` übergibt wie die PWA an die Route. */
  async function hub(t: LeadRig) {
    const tokens = new TokenService(t.db);
    const app = await createHubApp(hubAppDeps({ db: t.db, session: t.sessions, tokens, registry: t.registry, auth: { tokens, enforceTailnetIdentity: false } }));
    const human = tokens.issue("pixel").token;
    const post = (id: string, payload: Record<string, unknown>, who = human) =>
      app.inject({ method: "POST", url: `/api/sessions/${id}/handover`, headers: { authorization: `Bearer ${who}` }, payload });
    return { app, post, agent: tokens.issue("agent:mcp").token };
  }
  const lead = { lead: true, requestId: LEAD_REQUEST_ID, prompt: "Hier weiterarbeiten" };

  it("mit gebundenem Port trägt lead den Auftrag (200) und legt keine Session an", async () => {
    const t = await leadSetup();
    const { app, post } = await hub(t);
    try {
      const source = await t.quiet();
      const res = await post(source, { ...lead, adapter: "haltbar", model: "m1" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ requestId: LEAD_REQUEST_ID, from: source, target: { kind: "new", adapter: "haltbar", model: "m1" } });
      expect(t.calls).toEqual([
        { sourceId: source, request: { requestId: LEAD_REQUEST_ID, target: { kind: "new", adapter: "haltbar", model: "m1" }, prompt: "Hier weiterarbeiten" }, actor: "pixel" },
      ]);
      expect(t.sessions.list()).toHaveLength(1);
      // Die Auftrags-ID gehört zum Führungsweg: ohne sie ist der Auftrag unvollständig, nie P21.
      const incomplete = await post(source, { lead: true, adapter: "haltbar", prompt: "Hier weiterarbeiten" });
      expect(incomplete.statusCode).toBe(400);
      expect(t.calls).toHaveLength(1);
      expect(t.sessions.list()).toHaveLength(1);
    } finally {
      await app.close();
      await t.done();
    }
  });

  it("ein laufender Zug an der Quelle ist 422 mit Satz — der Port bleibt ungerrufen, die Quelle unberührt", async () => {
    const t = await leadSetup();
    const { app, post } = await hub(t);
    try {
      const source = await t.worked("Baue die Suche um");
      await t.working(source);
      const res = await post(source, { ...lead, adapter: "haltbar" });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ error: expect.stringMatching(/arbeitet noch/) });
      expect(t.calls).toEqual([]);
      expect(t.stops).toEqual([]);
      expect(t.sessions.get(source)).toMatchObject({ status: "working", parkReason: null });
    } finally {
      await app.close();
      await t.done();
    }
  });

  it("die Rückkehr trägt target statt adapter: verknüpft und ruhig wird angenommen, fremd ist 422", async () => {
    const t = await leadSetup();
    const { app, post } = await hub(t);
    try {
      const { a, b } = await chained(t);
      await t.moved(a, b);
      const fremd = await t.quiet();
      const stranger = await post(b, { ...lead, target: { kind: "existing", sessionId: fremd } });
      expect(stranger.statusCode).toBe(422);
      expect(stranger.json()).toMatchObject({ error: expect.stringMatching(/nicht mit dieser Session verknüpft/) });
      const ok = await post(b, { ...lead, target: { kind: "existing", sessionId: a } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toEqual({ requestId: LEAD_REQUEST_ID, from: b, target: { kind: "existing", sessionId: a } });
      // Beides zugleich ist kein Ziel, und ein Ziel trägt nur seine Kennung.
      expect((await post(b, { ...lead, adapter: "haltbar", target: { kind: "existing", sessionId: a } })).statusCode).toBe(400);
      expect((await post(b, { ...lead, target: { kind: "new", sessionId: a } })).statusCode).toBe(400);
      expect(t.calls).toHaveLength(1);
    } finally {
      await app.close();
      await t.done();
    }
  });

  it("ohne gebundenen Port antwortet lead laut 501 — ein Agent bleibt ausgesperrt, P21 antwortet daneben 201", async () => {
    const t = await leadSetup({ unbound: true });
    const { app, post, agent } = await hub(t);
    try {
      const source = await t.quiet();
      const body = { ...lead, adapter: "haltbar" };
      expect((await post(source, body, agent)).statusCode).toBe(403);
      const res = await post(source, body);
      expect(res.statusCode).toBe(501);
      expect(res.json()).toEqual({ error: "Führungswechsel noch nicht umgesetzt" });
      // Kein stiller P21 daneben: die Quelle ist unberührt, es gibt kein Ziel.
      expect(t.sessions.list()).toHaveLength(1);
      expect(t.sessions.get(source)).toMatchObject({ status: "idle", parkReason: null });
      const p21 = await post(source, { adapter: "haltbar", prompt: "Weiter geht es" });
      expect(p21.statusCode).toBe(201);
      expect(t.sessions.list()).toHaveLength(2);
    } finally {
      await app.close();
      await t.done();
    }
  });

  it("T117.13/7 requestId ohne lead und lead ohne requestId sind 400 — nichts erreicht P21 oder den Port", async () => {
    const t = await leadSetup();
    const { app, post } = await hub(t);
    try {
      const source = await t.quiet();
      const fremd = await t.quiet();
      const unvollständig: Record<string, unknown>[] = [
        { lead: true, adapter: "haltbar", prompt: "x" },
        { requestId: LEAD_REQUEST_ID, adapter: "haltbar", prompt: "x" },
        { lead: false, requestId: LEAD_REQUEST_ID, adapter: "haltbar", prompt: "x" },
        { lead: "ja", requestId: LEAD_REQUEST_ID, adapter: "haltbar", prompt: "x" },
        { target: { kind: "existing", sessionId: fremd }, adapter: "haltbar", prompt: "x" },
      ];
      for (const payload of unvollständig) {
        const res = await post(source, payload);
        expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      }
      expect(t.sessions.list()).toHaveLength(2); // kein stiller P21-Fallback
      expect(t.calls).toEqual([]);
      // Weder lead noch requestId: P21, wie bisher.
      const p21 = await post(source, { adapter: "haltbar", model: "m1", prompt: "Weiter geht es" });
      expect(p21.statusCode).toBe(201);
      expect(t.sessions.list()).toHaveLength(3);
    } finally {
      await app.close();
      await t.done();
    }
  });
});

/** A→B über P21: die Kette entsteht über `handoverFrom`; P21 verschiebt keine Führung, A „führt“ also weiter. */
async function chained(t: LeadRig) {
  const a = await t.quiet();
  const b = (await t.sessions.handover(a, { adapter: "haltbar", prompt: "Erst hier weiter" }, "tester")).id;
  await t.calm(b);
  expect(t.sessions.get(b)?.status).toBe("idle");
  return { a, b };
}

/** EPIC-P117 T117.13: die Rückkehr der Führung in eine bestehende Session (ADR-0155 §4 „Ziel“). */
describe("Rückkehr in eine verknüpfte Session (EPIC-P117 T117.13)", () => {
  it("T117.13/6 taugt nur eine verknüpfte, ruhige Session, die nicht selbst führt", async () => {
    const t = await leadSetup();
    try {
      const { a, b } = await chained(t);
      const fremd = await t.quiet();
      await expect(t.lead(b, { kind: "existing", sessionId: a })).rejects.toThrow(/führt bereits selbst/);
      await expect(t.lead(b, { kind: "existing", sessionId: fremd })).rejects.toThrow(/nicht mit dieser Session verknüpft/);
      await expect(t.lead(b, { kind: "existing", sessionId: "gibt-es-nicht" })).rejects.toThrow(/unbekannt/);
      await expect(t.lead(b, { kind: "existing", sessionId: b })).rejects.toThrow(/ist die Quelle selbst/);
      expect(t.calls).toEqual([]);

      await t.moved(a, b); // A hat abgegeben (Schritt 4) — die Rückkehr B→A ist jetzt erlaubt.
      await t.lead(b, { kind: "existing", sessionId: a }, "Und zurück");
      expect(t.calls).toEqual([
        { sourceId: b, request: { requestId: LEAD_REQUEST_ID, target: { kind: "existing", sessionId: a }, prompt: "Und zurück" }, actor: "tester" },
      ]);
    } finally {
      await t.done();
    }
  });

  it("ein verknüpftes, abgegebenes Ziel mit laufendem Zug taugt nicht — die Quelle bleibt unberührt", async () => {
    const t = await leadSetup();
    try {
      const { a, b } = await chained(t);
      // EPIC-P117 T117.14: eine abgegebene Session nimmt selbst keinen Prompt mehr an — der Zug läuft also schon, bevor sie abgibt.
      await t.deliver(a, "doch noch einmal"); // A wacht aus der Pause auf und arbeitet.
      expect(t.sessions.get(a)?.status).toBe("working");
      await t.moved(a, b);
      await expect(t.lead(b, { kind: "existing", sessionId: a })).rejects.toThrow(/arbeitet noch/);
      expect(t.calls).toEqual([]);
      expect(t.sessions.get(b)).toMatchObject({ status: "idle", parkReason: null });
    } finally {
      await t.done();
    }
  });

  it("eine archivierte Session ist kein Rückkehr-Ziel: sie kann nicht arbeiten — aus dem Archiv geholt taugt sie", async () => {
    const t = await leadSetup();
    try {
      const { a, b } = await chained(t);
      await t.moved(a, b);
      await t.sessions.archive(a, true, "tester");
      expect(t.sessions.get(a)?.archived).toBe(true);
      await expect(t.lead(b, { kind: "existing", sessionId: a })).rejects.toThrow(/archiviert/);
      expect(t.calls).toEqual([]);

      await t.sessions.archive(a, false, "tester");
      await t.lead(b, { kind: "existing", sessionId: a });
      expect(t.calls).toHaveLength(1);
    } finally {
      await t.done();
    }
  });

  it("die Kette gilt in beide Richtungen und über Zwischenglieder: A→B→C darf nach A zurück", async () => {
    const t = await leadSetup();
    try {
      const a = await t.quiet();
      const b = (await t.sessions.handover(a, { adapter: "haltbar", prompt: "Erst hier" }, "tester")).id;
      await t.calm(b);
      const c = (await t.sessions.handover(b, { adapter: "haltbar", prompt: "Nun hier" }, "tester")).id;
      await t.calm(c);
      await expect(t.lead(c, { kind: "existing", sessionId: a })).rejects.toThrow(/führt bereits selbst/);
      await t.moved(a, b);
      await t.moved(b, c);
      await t.lead(c, { kind: "existing", sessionId: a }, "Zurück zum Anfang");
      expect(t.calls.map((call) => call.request.target)).toEqual([{ kind: "existing", sessionId: a }]);
    } finally {
      await t.done();
    }
  });

  it("die Regeln: abgegeben oder gesperrt taugt als Ziel; führend, wechselnd oder unlesbar nicht", () => {
    const führung = (state: LeadProjection["state"], unreadable = 0): LeadProjection => ({ state, ignored: 0, unreadable });
    expect(leadTargetRefusal(führung("moved"))).toBeNull();
    expect(leadTargetRefusal(führung("locked"))).toBeNull();
    expect(leadTargetRefusal(führung("leading"))).toMatch(/führt bereits selbst/);
    expect(leadTargetRefusal(führung("moving"))).toMatch(/wechselt gerade/);
    expect(leadTargetRefusal(führung("moved", 1))).toMatch(/unlesbar/);
  });

  it("ruhig heißt: kein Zug und leere Warteschlange — der Zug steht vor der Warteschlange, und der Satz nennt, wer nicht ruhig ist", () => {
    for (const status of ["idle", "parked", "stopped", "stopping", "error", "interrupted"] as const) {
      expect(busyRefusal("Die Quelle", status, 0), status).toBeNull();
    }
    for (const status of ["starting", "working", "waiting_approval"] as const) {
      expect(busyRefusal("Die Quelle", status, 0), status).toMatch(/^Die Quelle arbeitet noch \(Status [a-z_]+\)\./);
      expect(busyRefusal("Die Quelle", status, 2), status).toMatch(/arbeitet noch/); // der Zug zuerst
      expect(busyRefusal("Session 4711", status, 2), status).toMatch(/^Session 4711 arbeitet noch/);
    }
    expect(busyRefusal("Die Quelle", "parked", 3)).toMatch(/^Die Quelle hat eine nicht leere Warteschlange \(3 vorgemerkt\)/);
  });
});
