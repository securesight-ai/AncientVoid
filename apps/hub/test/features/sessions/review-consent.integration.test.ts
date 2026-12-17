import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SecondOpinionEvent } from "@ancientvoid/contracts";
import { sha256Hex } from "../../../src/features/sessions/infrastructure/second-opinion-crypto.ts";
import { createSecondOpinionState, foldSecondOpinions } from "../../../src/features/sessions/domain/session-links.ts";
import {
  ANTWORT,
  FREIGABE_MS,
  FRAGE,
  PATCH_R1,
  PATCH_R2,
  zweitmeinungsHub,
  zweitmeinungsEreignisse,
} from "./review-consent.support.ts";

/**
 * Der Wächter zählt Aufrufe des Ports `startSecondOpinion` — jede Abweichung zwischen
 * Vorschau und Versand ergibt null Aufrufe (ADR-0155 §3 „Freigabe“, AC-P117-5, PM117-4).
 */
describe("Freigabe der Zweitmeinung (EPIC-P117 T117.9, ADR-0155 §3, AC-P117-5)", () => {
  it("unverändert: Vorschau → Versand → genau ein Aufruf, und das Journal trägt vorbereitet vor dem Aufruf (K5/K7)", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: "m1", blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(200);
      const { prompt, consent, expiresAt, ...entwurf } = vorschau.json();
      expect(prompt).toContain(FRAGE);
      expect(prompt).toContain(ANTWORT);
      expect(entwurf).toEqual({ bytes: Buffer.byteLength(prompt, "utf8"), parts: [{ name: "Auftrag", bytes: expect.any(Number) }, { name: `Frage (seq ${seq - 1})`, bytes: expect.any(Number) }, { name: `Antwort (seq ${seq})`, bytes: expect.any(Number) }], missing: [] });
      expect(expiresAt).toBe(new Date(hub.now + FREIGABE_MS).toISOString());
      expect(hub.starts).toEqual([]);

      const res = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent });
      expect(res.statusCode, res.body).toBe(202);
      // Genau ein Aufruf — mit dem wortgleichen Text der Vorschau und seiner Absicht.
      expect(hub.starts).toHaveLength(1);
      const order = hub.starts[0]!;
      expect(order.prompt).toBe(prompt);
      expect(order.request).toEqual({ ...anfrage, sourceSessionId: id, contentHash: sha256Hex(prompt), actor: "pixel-9", createdAt: expect.any(String) });
      expect(res.json()).toEqual({ request: order!.request, state: "vorbereitet" });
      // Journal vor dem Aufruf (ADR-0155 „Lebenszyklus“) — klein genug für das Ereignis (K5), faltbar (K7).
      expect(hub.journalVorStart).toEqual([true]);
      const journal = await hub.store.replay(id);
      const [ereignis] = zweitmeinungsEreignisse(journal);
      expect(ereignis?.blobRef).toBeNull();
      expect(ereignis?.payload.truncated).toBeUndefined();
      expect(SecondOpinionEvent.parse(ereignis!.payload).request).toEqual(order!.request);
      expect(foldSecondOpinions(createSecondOpinionState(), journal).requests.map((r) => [r.requestId, r.state])).toEqual([[anfrage.requestId, "vorbereitet"]]);
    } finally {
      await hub.close();
    }
  });

  it("geänderte Revision: r1 in der Vorschau, r2 beim Versand → 409 consent_stale/revision_changed, null Aufrufe; neue Vorschau → genau einer", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      hub.diff.current = { baseRef: "main", headSha: "r1", patch: PATCH_R1, truncated: false };
      const r1 = { requestId: randomUUID(), kind: "diff", subject: { baseRef: "main", headSha: "r1" }, adapter: "ziel", model: null, blind: true };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, r1);
      expect(vorschau.statusCode, vorschau.body).toBe(200);
      expect(vorschau.json().prompt).toContain(PATCH_R1);

      // Die Quelle steht jetzt auf r2 — die Freigabe von r1 deckt das nicht.
      hub.diff.current = { baseRef: "main", headSha: "r2", patch: PATCH_R2, truncated: false };
      const veraltet = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...r1, consent: vorschau.json().consent });
      expect(veraltet.statusCode, veraltet.body).toBe(409);
      expect(veraltet.json()).toMatchObject({ error: "consent_stale", detail: "revision_changed" });
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);

      // Gleiche Anfrage über den neuen Stand: neue Vorschau, dann genau ein Aufruf.
      const r2 = { ...r1, requestId: randomUUID(), subject: { baseRef: "main", headSha: "r2" } };
      const neu = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, r2);
      expect(neu.statusCode, neu.body).toBe(200);
      expect(neu.json().prompt).toContain(PATCH_R2);
      expect(neu.json().prompt).not.toContain(PATCH_R1);
      const ok = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...r2, consent: neu.json().consent });
      expect(ok.statusCode, ok.body).toBe(202);
      expect(hub.starts).toHaveLength(1);
      expect(hub.starts[0]!.request.subject).toEqual({ baseRef: "main", headSha: "r2" });
    } finally {
      await hub.close();
    }
  });

  it("Zielwechsel: Vorschau für Ziel A/Modell X, Versand mit anderem Modell oder Adapter → null Aufrufe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: "x", blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(200);
      for (const anders of [{ model: "y" }, { model: null }, { adapter: "ziel2", model: "x" }]) {
        const res = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...anfrage, ...anders, consent: vorschau.json().consent });
        expect(res.statusCode, `${JSON.stringify(anders)}: ${res.body}`).toBe(409);
        expect(res.json(), JSON.stringify(anders)).toMatchObject({ error: "consent_stale", detail: "target_changed" });
      }
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Secret: ohne Geheimnis in der Vorschau, ein neu lesbarer Blob mit Geheimnis vor dem Versand → null Aufrufe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle("[lang] [geheim:Holunder-4711] Wie steht die Suche?");
      // Die Antwort liegt in einem K5-Blob; er fehlt auf der Platte, als sei er nie angekommen.
      const antwort = (await hub.store.replay(id)).find((e) => e.type === "assistant")!;
      const blobPfad = join(hub.store.sessionDir(id), "blobs", antwort.blobRef!.slice("sha256:".length));
      const bytes = await readFile(blobPfad);
      await rm(blobPfad);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(200);
      expect(vorschau.json().missing).toEqual([{ what: `Antwort (seq ${seq})`, ref: antwort.blobRef }]);
      expect(vorschau.json().prompt).toContain("[LEERSTELLE");

      // Der Blob wird lesbar — und trägt ein Geheimnis: der Scan läuft erneut, vor jedem Aufruf.
      await writeFile(blobPfad, bytes);
      const res = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent: vorschau.json().consent });
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ error: "consent_stale", detail: "secret_found", names: ["SUDO_PASSWORD"] });
      expect(res.body).not.toContain("Holunder-4711");
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Secret: ein Geheimnis schon in der Vorschau → Vorschau lehnt ab (428, nie den Wert), null Aufrufe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle("[geheim:Schlehe-5232] Wie steht die Suche?");
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(428);
      expect(vorschau.json()).toMatchObject({ code: "secret_held", names: ["SUDO_PASSWORD"] });
      expect(vorschau.body).not.toContain("Schlehe-5232");
      expect(vorschau.json()).not.toHaveProperty("consent");
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("widerrufener Zugriff: Token zwischen Vorschau und Versand entziehen → 401 am Hook, null Aufrufe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(200);
      expect(hub.tokens.revoke("pixel-9")).toBe(1);
      const res = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent: vorschau.json().consent });
      expect(res.statusCode).toBe(401);
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("Ablauf (10 Minuten, Uhr injiziert) und anderer Akteur → null Aufrufe; das andere Gerät mit eigener Vorschau → genau einer", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(vorschau.statusCode, vorschau.body).toBe(200);

      hub.now += FREIGABE_MS + 1_000;
      const abgelaufen = await hub.post(handy, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent: vorschau.json().consent });
      expect(abgelaufen.statusCode, abgelaufen.body).toBe(409);
      expect(abgelaufen.json()).toMatchObject({ error: "consent_stale", detail: "expired" });
      expect(hub.starts).toEqual([]);

      // Frische Vorschau — aber ein anderes Gerät sendet sie: die Freigabe gilt für den Akteur.
      const frisch = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(frisch.statusCode, frisch.body).toBe(200);
      const tablet = hub.token("tablet");
      const fremd = await hub.post(tablet, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent: frisch.json().consent });
      expect(fremd.statusCode, fremd.body).toBe(409);
      expect(fremd.json()).toMatchObject({ error: "consent_stale", detail: "actor_mismatch" });
      expect(hub.starts).toEqual([]);
      expect(await hub.auftraege(id)).toEqual([]);

      const eigene = await hub.post(tablet, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      expect(eigene.statusCode, eigene.body).toBe(200);
      const ok = await hub.post(tablet, `/api/sessions/${id}/second-opinion`, { ...anfrage, consent: eigene.json().consent });
      expect(ok.statusCode, ok.body).toBe(202);
      expect(hub.starts).toHaveLength(1);
      expect(hub.starts[0]!.request.actor).toBe("tablet");
    } finally {
      await hub.close();
    }
  });

  it("gleiche requestId erneut senden (unverändert) → bekannter Stand, kein zweiter Aufruf — auch gleichzeitig und nach abgelaufener Freigabe", async () => {
    const hub = await zweitmeinungsHub();
    try {
      const { id, seq } = await hub.quelle(FRAGE);
      const handy = hub.token("pixel-9");
      const anfrage = { requestId: randomUUID(), kind: "message", subject: { seq }, adapter: "ziel", model: null, blind: false };
      const vorschau = await hub.post(handy, `/api/sessions/${id}/second-opinion/preview`, anfrage);
      const body = { ...anfrage, consent: vorschau.json().consent };
      // Doppelklick / verlorene Quittung: beide Senden laufen zugleich.
      const [erst, zweit] = await Promise.all([hub.post(handy, `/api/sessions/${id}/second-opinion`, body), hub.post(handy, `/api/sessions/${id}/second-opinion`, body)]);
      expect([erst.statusCode, zweit.statusCode].sort(), `${erst.body} ${zweit.body}`).toEqual([200, 202]);
      const bekannt = [erst, zweit].find((r) => r.statusCode === 200)!;
      expect(bekannt.json()).toEqual({ request: hub.starts[0]!.request, state: "vorbereitet", duplicate: true });
      expect(hub.starts).toHaveLength(1);

      // Auch nach Ablauf der Freigabe: die ID ist vergeben, es startet nichts ein zweites Mal.
      hub.now += FREIGABE_MS + 1_000;
      const spaet = await hub.post(handy, `/api/sessions/${id}/second-opinion`, body);
      expect(spaet.statusCode, spaet.body).toBe(200);
      expect(spaet.json().duplicate).toBe(true);
      expect(hub.starts).toHaveLength(1);
    } finally {
      await hub.close();
    }
  });
});
