import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SecondOpinionEvent, SecondOpinionRequest } from "@ancientvoid/contracts";
import { SecondOpinionStartUnavailable } from "../../../src/features/sessions/application/second-opinion-ports.ts";
import { secondOpinionStartUnavailable } from "../../../src/composition/second-opinion.ts";
import { FRAGE, zweitmeinungsHub, vorschau, versand } from "./review-consent.support.ts";

/** Alles, was vor Vorschau und Versand geprüft wird — jeweils mit Aufrufzähler (ADR-0155 §3 „Freigabe“). */
describe("Wächter der Zweitmeinung (EPIC-P117 T117.9, ADR-0155 §3)", () => {
  it("Rollen: Vorschau dürfen Mensch und Fleet, Versand nur der Mensch — Agent, Display, Begleiter und Brücke: 403, null Aufrufe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const url = `/api/sessions/${id}/second-opinion`;
      for (const label of ["agent:mcp", "display:flur", "bridge:s1", "companion:pc"]) {
        const token = hub.token(label);
        const v = await hub.post(token, `${url}/preview`, anfrage);
        expect(v.statusCode, `${label}: ${v.body}`).toBe(403);
        const s = await hub.post(token, url, { ...anfrage, consent: "egal" });
        expect(s.statusCode, label).toBe(403);
        // Ein Agent scheitert an seiner Zeile der Policy-Tabelle; Display, Brücke und Begleiter schon am Auth-Hook.
        const erwartet = label === "agent:mcp" ? `Nicht erlaubt für ${label}: sessions.second_opinion.` : `${label.split(":")[0]} token not allowed here`;
        expect(v.json(), label).toMatchObject({ error: expect.stringContaining(erwartet) });
        expect(s.json(), label).toMatchObject({ error: expect.stringContaining(erwartet) });
      }
      // Die Flotte sieht die Vorschau — senden bleibt dem Menschen am eigenen Hub (ADR-0155 „Rollen“).
      const fleet = hub.token("fleet:home");
      const v = await hub.post(fleet, `${url}/preview`, anfrage);
      expect(v.statusCode, v.body).toBe(200);
      const s = await hub.post(fleet, url, { ...anfrage, consent: v.json().consent });
      expect(s.statusCode, s.body).toBe(403);
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Ziel: nicht registriert oder ohne isolatedReview → 422, null Aufrufe (PM117-5, AC-P117-6)", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      for (const [adapter, error] of [["quelle", "target_not_isolated"], ["gibt-es-nicht", "target_unavailable"]] as const) {
        const res = await vorschau(hub, handy, id, { requestId: randomUUID(), kind: "message", subject: { seq }, adapter, model: null, blind: false });
        expect(res.statusCode, res.body).toBe(422);
        expect(res.json()).toMatchObject({ error, detail: expect.stringContaining(adapter) });
      }
      expect(hub.starts).toEqual([]);
      // Seit T117.10 meldet der Dummy `isolatedReview` (nichts in ihm ist ausführbar) — er passiert den Wächter der Vorschau.
      const dummy = await vorschau(hub, handy, id, { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "dummy", model: null, blind: false });
      expect(dummy.statusCode, dummy.body).toBe(200);
      expect(hub.starts).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("höchstens ein offener Auftrag je Quelle: ein zweiter Versand läuft nicht — auch nicht gleichzeitig", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const wunsch = () => ({ requestId: randomUUID(), kind: "message" as const, subject: { seq }, adapter: "ziel", model: null as string | null, blind: false });
      const [a, b] = [wunsch(), wunsch()];
      const freigabe = async (w: typeof a): Promise<string> => (await vorschau(hub, handy, id, w)).json().consent as string;
      const [fa, fb] = await Promise.all([freigabe(a), freigabe(b)]);
      // Der erste Start bleibt offen (sein Auftrag ist journalisiert), während der zweite Versand ankommt.
      let aufloesen!: () => void;
      hub.halten = new Promise<void>((r) => { aufloesen = r; });
      const laufend = Promise.all([versand(hub, handy, id, a, fa), versand(hub, handy, id, b, fb)]);
      await expect.poll(() => hub.starts.length, { timeout: 10_000 }).toBe(1);
      aufloesen();
      const [erst, zweit] = await laufend;
      expect([erst.statusCode, zweit.statusCode].sort(), `${erst.body} ${zweit.body}`).toEqual([202, 409]);
      const abgelehnt = [erst, zweit].find((r) => r.statusCode === 409)!;
      expect(abgelehnt.json()).toMatchObject({ error: "open_request" });
      expect(hub.starts).toHaveLength(1);
      // Solange der Auftrag offen ist, bekommt die Quelle auch keine neue Vorschau.
      const neu = await vorschau(hub, handy, id, wunsch());
      expect(neu.statusCode, neu.body).toBe(409);
      expect(neu.json()).toMatchObject({ error: "open_request" });
      expect(await hub.auftraege(id)).toHaveLength(1);
    } finally {
      await hub.close();
    }
  });

  it("Budget der Quelle: erschöpft → 422 vor der Vorschau und erneut vor dem Versand", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const handy = hub.token("pixel-9");
      const leer = await hub.quelle("[kosten] Was kostet das?", { budgetUsd: 1 });
      expect(hub.sessions.get(leer.id)?.parkReason).toBe("budget");
      const vor = await vorschau(hub, handy, leer.id, { requestId: randomUUID(), kind: "message", subject: { seq: leer.seq }, adapter: "ziel", model: null, blind: false });
      expect(vor.statusCode, vor.body).toBe(422);
      expect(vor.json()).toMatchObject({ error: "budget_exhausted" });

      // Zwischen Vorschau und Versand läuft das Konto voll — der Versand prüft es erneut.
      const { id, seq } = await hub.quelle(FRAGE, { budgetUsd: 1 });
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const v = await vorschau(hub, handy, id, anfrage);
      expect(v.statusCode, v.body).toBe(200);
      const steer = await hub.post(handy, `/api/sessions/${id}/steer`, { kind: "prompt", text: "[kosten] Noch mal" });
      expect(steer.statusCode, steer.body).toBe(200);
      await expect.poll(() => hub.sessions.get(id)?.parkReason, { timeout: 10_000 }).toBe("budget");
      const s = await versand(hub, handy, id, anfrage, v.json().consent);
      expect(s.statusCode, s.body).toBe(422);
      expect(s.json()).toMatchObject({ error: "budget_exhausted" });
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("keine Rekursion: eine Quelle, die selbst technisches Ziel ist, bekommt keine Zweitmeinung", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle("[ziel] Wie steht die Suche?");
      const res = await vorschau(hub, hub.token("pixel-9"), id, { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false });
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json()).toMatchObject({ error: "source_is_target" });
      expect(hub.starts).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("andere Daten unter derselben requestId: Konflikt in Vorschau und Versand — nie ein zweiter Aufruf", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message" as const, subject: { seq }, adapter: "ziel", model: null as string | null, blind: false };
      const v = await vorschau(hub, handy, id, anfrage);
      expect((await versand(hub, handy, id, anfrage, v.json().consent)).statusCode).toBe(202);
      for (const anders of [{ model: "y" }, { blind: true }, { subject: { seq: seq - 1 } }]) {
        const neu = await vorschau(hub, handy, id, { ...anfrage, ...anders });
        expect(neu.statusCode, neu.body).toBe(409);
        expect(neu.json()).toMatchObject({ error: "request_conflict" });
        const s = await versand(hub, handy, id, { ...anfrage, ...anders }, v.json().consent);
        expect(s.statusCode, s.body).toBe(409);
        expect(s.json()).toMatchObject({ error: "request_conflict" });
      }
      // Ein anderes Gerät wiederholt die Anfrage: ebenfalls Konflikt — die Freigabe gilt für den Akteur.
      const fremd = await versand(hub, hub.token("tablet"), id, anfrage, v.json().consent);
      expect(fremd.statusCode, fremd.body).toBe(409);
      expect(hub.starts).toHaveLength(1);
    } finally {
      await hub.close();
    }
  });

  it("Secret-Datei wächst zwischen Vorschau und Versand — der Prompt ist unverändert, nur der Scan hält an", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle("[token:Wacholder-8123] Wie steht die Suche?");
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const v = await vorschau(hub, handy, id, anfrage);
      expect(v.statusCode, v.body).toBe(200);
      await writeFile(hub.access.state().path, `TANNE=Wacholder-8123\n`);
      const s = await versand(hub, handy, id, anfrage, v.json().consent);
      expect(s.statusCode, s.body).toBe(409);
      expect(s.json()).toMatchObject({ error: "consent_stale", detail: "secret_found", names: ["TANNE"] });
      expect(s.body).not.toContain("Wacholder-8123");
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
      const neu = await vorschau(hub, handy, id, anfrage);
      expect(neu.statusCode, neu.body).toBe(428);
      expect(neu.json()).toMatchObject({ code: "secret_held", names: ["TANNE"] });
    } finally {
      await hub.close();
    }
  });

  it("K5: ein Akteur, der das Ereignis sprengen würde, bekommt keine Freigabe; ohne Häfen antwortet die Fläche 501", async () => {
    const hub = await zweitmeinungsHub({ haefen: "composition" });
    const ohne = await zweitmeinungsHub({ haefen: "keine" });
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const anfrage = { requestId: randomUUID(), kind: "message" as const, subject: { seq }, adapter: "ziel", model: null as string | null, blind: false };
      const lang = hub.token("x".repeat(3900));
      const zuGross = await vorschau(hub, lang, id, anfrage);
      expect(zuGross.statusCode, zuGross.body).toBe(422);
      expect(zuGross.json()).toMatchObject({ error: "request_too_large" });
      // Ein langer Akteur, der gerade noch passt (eigene Quelle — hier ist schon ein Auftrag offen): das Ereignis bleibt inline.
      const zweite = await hub.quelle(FRAGE);
      const knapp = hub.token("y".repeat(3400));
      const wKnapp = { ...anfrage, requestId: randomUUID(), subject: { seq: zweite.seq } };
      const passt = await vorschau(hub, knapp, zweite.id, wKnapp);
      expect(passt.statusCode, passt.body).toBe(200);
      await versand(hub, knapp, zweite.id, wKnapp, passt.json().consent);
      const ereignis = (await hub.store.replay(zweite.id)).find((e) => e.payload.kind === "session.second_opinion" && e.payload.requestId === wKnapp.requestId);
      expect(ereignis?.blobRef).toBeNull();
      expect(SecondOpinionEvent.parse(ereignis!.payload).request?.actor).toBe("y".repeat(3400));

      // Die echte Verdrahtung: Vorschau trägt, der Zielstart ist bis T117.11 laut 501 — nach `vorbereitet`.
      const handy = hub.token("pixel-9");
      const v = await vorschau(hub, handy, id, anfrage);
      expect(v.statusCode, v.body).toBe(200);
      const s = await versand(hub, handy, id, anfrage, v.json().consent);
      expect(s.statusCode, s.body).toBe(501);
      expect(s.json()).toMatchObject({ error: expect.stringContaining("T117.11") });
      expect(await hub.auftraege(id)).toEqual([{ requestId: anfrage.requestId, state: "vorbereitet" }]);
      const auftrag = SecondOpinionRequest.parse({ requestId: anfrage.requestId, sourceSessionId: id, kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false, contentHash: "a".repeat(64), actor: "pixel-9", createdAt: new Date(hub.now).toISOString() });
      await expect(secondOpinionStartUnavailable.start({ request: auftrag, prompt: "x" })).rejects.toBeInstanceOf(SecondOpinionStartUnavailable);

      const { id: id2, seq: seq2 } = await ohne.quelle(FRAGE);
      const nicht = await vorschau(ohne, ohne.token("pixel-9"), id2, { ...anfrage, requestId: randomUUID(), subject: { seq: seq2 } });
      expect(nicht.statusCode, nicht.body).toBe(501);
      expect(nicht.json()).toMatchObject({ error: "second_opinion_not_wired" });
    } finally {
      await hub.close();
      await ohne.close();
    }
  });

  it("gewählte Zusatzteile stehen im Entwurf, unter dem Hash und im versendeten Prompt — ohne sie ist es ein anderer Inhalt", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const handy = hub.token("pixel-9");
      const gewaehlt = [{ name: "regel", label: "Regeln", ref: "AGENTS.md:12", text: "Kommentare sparsam." }];
      const rahmen = "--- Anfang Auswahl · Regeln (AGENTS.md:12) ---\nKommentare sparsam.\n--- Ende Auswahl · Regeln (AGENTS.md:12) ---";
      const { id, seq } = await hub.quelle(FRAGE);
      const w = { requestId: randomUUID(), kind: "message" as const, subject: { seq }, adapter: "ziel", model: null as string | null, blind: false };
      const v = await vorschau(hub, handy, id, { ...w, chosen: gewaehlt });
      expect(v.statusCode, v.body).toBe(200);
      expect(v.json().parts.at(-1)?.name).toBe("Auswahl · Regeln (AGENTS.md:12)");
      expect(v.json().prompt).toContain(rahmen);
      const ok = await versand(hub, handy, id, { ...w, chosen: gewaehlt }, v.json().consent);
      expect(ok.statusCode, ok.body).toBe(202);
      expect(hub.starts[0]!.prompt).toBe(v.json().prompt);

      const zweite = await hub.quelle(FRAGE);
      const w2 = { ...w, requestId: randomUUID(), subject: { seq: zweite.seq } };
      const v2 = await vorschau(hub, handy, zweite.id, { ...w2, chosen: gewaehlt });
      expect(v2.statusCode, v2.body).toBe(200);
      const ohne = await versand(hub, handy, zweite.id, w2, v2.json().consent);
      expect(ohne.statusCode, ohne.body).toBe(409);
      expect(ohne.json()).toMatchObject({ error: "consent_stale", detail: "content_changed" });
      expect(hub.starts).toHaveLength(1);
      expect(await hub.auftraege(zweite.id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("interner Aufruf: POST /api/sessions lehnt args.secondOpinion mit 422 ab — andere args bleiben erlaubt", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const handy = hub.token("pixel-9");
      const projekt = join(hub.dir, "intern");
      await mkdir(projekt, { recursive: true });
      const vorher = hub.sessions.list().length;
      const abgelehnt = await hub.post(handy, "/api/sessions", { adapter: "quelle", project: projekt, workspaceMode: "direct", args: { secondOpinion: { requestId: randomUUID() } } });
      expect(abgelehnt.statusCode, abgelehnt.body).toBe(422);
      expect(abgelehnt.json()).toMatchObject({ error: expect.stringContaining("interner Aufruf") });
      expect(hub.sessions.list()).toHaveLength(vorher);
      const erlaubt = await hub.post(handy, "/api/sessions", { adapter: "quelle", project: projekt, workspaceMode: "direct", args: { notiz: 1 } });
      expect(erlaubt.statusCode, erlaubt.body).toBe(201);
    } finally {
      await hub.close();
    }
  });

  it("Eingang: unbekannte Quelle 404, unpassender Bezug oder fehlende Freigabe 400 — nichts passiert", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const handy = hub.token("pixel-9");
      const { id, seq } = await hub.quelle(FRAGE);
      const url = `/api/sessions/${id}/second-opinion`;
      expect((await hub.post(handy, "/api/sessions/unbekannt/second-opinion/preview", {})).statusCode).toBe(404);
      expect((await hub.post(handy, "/api/sessions/unbekannt/second-opinion", { consent: "x" })).statusCode).toBe(404);
      for (const kaputt of [
        { requestId: "keine-uuid", kind: "diff", subject: { baseRef: "main", headSha: "r1" }, adapter: "ziel", model: null, blind: false },
        { requestId: randomUUID(), kind: "message", subject: { baseRef: "main", headSha: "r1" }, adapter: "ziel", model: null, blind: false },
        { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null },
        { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", blind: false },
      ]) {
        const res = await hub.post(handy, `${url}/preview`, kaputt);
        expect(res.statusCode, res.body).toBe(400);
        expect(res.json()).toMatchObject({ error: "invalid second opinion" });
      }
      const ohne = await hub.post(handy, url, { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false });
      expect(ohne.statusCode, ohne.body).toBe(400);
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });
});
