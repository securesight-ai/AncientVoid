import { describe, expect, it } from "vitest";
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
});
