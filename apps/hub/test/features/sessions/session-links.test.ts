import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import {
  chainOf,
  createLeadState,
  createSecondOpinionState,
  foldLead,
  foldSecondOpinions,
  secondOpinionLinks,
  unreadableLinks,
} from "../../../src/features/sessions/domain/session-links.ts";

const A = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
const B = "b47a1e9c-2d3f-4a5b-9c6d-7e8f9a0b1c2d";
const C = "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f";
const F = "d94e6a1b-3c4d-4e5f-8a7b-9c8d7e6f5a4b";

const requestA = {
  requestId: A,
  sourceSessionId: "quelle",
  kind: "message",
  subject: { seq: 12 },
  adapter: "claude",
  model: "opus",
  blind: true,
  contentHash: "a".repeat(64),
  actor: "jan",
  createdAt: "2026-12-17T10:00:00.000Z",
};
const requestB = {
  requestId: B,
  sourceSessionId: "quelle",
  kind: "diff",
  subject: { baseRef: "main", headSha: "31172f3" },
  adapter: "claude",
  model: null,
  blind: false,
  contentHash: "b".repeat(64),
  actor: "jan",
  createdAt: "2026-12-17T10:00:01.000Z",
};

let seq = 0;
const ev = (sessionId: string, type: NormalizedEvent["type"], payload: Record<string, unknown>): NormalizedEvent => ({
  seq: ++seq,
  ts: "2026-12-17T10:00:00.000Z",
  sessionId,
  type,
  summary: typeof payload.kind === "string" ? payload.kind : type,
  payload,
  blobRef: null,
});
const quelle = (payload: Record<string, unknown>) => ev("quelle", "system", payload);
const fuehrung = (kind: string, payload: Record<string, unknown> = {}) => quelle({ kind, requestId: F, ...payload });
const newTarget = { kind: "new", adapter: "claude", model: "opus" };

/** Journal einer Quelle: zwei Aufträge, einer abgebrochen mit verspätetem Ergebnis, dazu ein Führungswechsel. */
function quelleStrom(): NormalizedEvent[] {
  seq = 0;
  return [
    quelle({ kind: "session.created", adapter: "claude", project: "/p" }),
    ev("quelle", "user", { kind: "session.prompt", text: "Prüfe die Suche" }),
    ev("quelle", "assistant", { text: "Die Suche steht" }),
    quelle({ kind: "session.second_opinion", requestId: A, state: "vorbereitet", request: requestA }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "vorbereitet", request: requestB }),
    quelle({ kind: "session.second_opinion", requestId: A, state: "gestartet", targetSessionId: "ziel-a" }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "gestartet", targetSessionId: "ziel-b" }),
    quelle({ kind: "session.second_opinion", requestId: A, state: "abgebrochen", reason: "von der Person abgebrochen" }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "fertig", targetSessionId: "ziel-b", result: { seq: 7, bytes: 42110 } }),
    quelle({ kind: "session.second_opinion_late", requestId: A, seq: 9, bytes: 1200 }),
    // PM117-6: ein Ergebnis nach dem Abbruch kommt als gewöhnliches Ereignis — es bleibt beim Abbruch.
    quelle({ kind: "session.second_opinion", requestId: A, state: "fertig", result: { seq: 9, bytes: 1200 } }),
    fuehrung("session.lead_moving", { target: newTarget }),
    fuehrung("session.lead_moved", { to: "ziel-f" }),
  ];
}

/** Journal eines frisch angelegten Ziels: gesperrt bis zur Ankunft, dazu der Spiegel eines Auftrags. */
function zielStrom(): NormalizedEvent[] {
  seq = 0;
  const ziel = (type: NormalizedEvent["type"], payload: Record<string, unknown>) => ev("ziel", type, payload);
  return [
    ziel("system", { kind: "session.created", adapter: "claude", project: "/p", lead: { requestId: F } }),
    ziel("system", { kind: "session.second_opinion_in", requestId: A, fromSessionId: "quelle" }),
    ziel("user", { kind: "session.prompt", text: "Übernimm" }),
    ziel("system", { kind: "session.lead_arrived", requestId: F, from: "quelle" }),
  ];
}

/** Journal mit Fremdem und Unlesbarem: Anfragen ohne Vorstufe, kaputte Nutzlasten, Führungs-Ereignisse ohne Wirkung. */
function mischStrom(): NormalizedEvent[] {
  seq = 0;
  return [
    quelle({ kind: "session.second_opinion", requestId: C, state: "gestartet", targetSessionId: "ziel-c" }),
    quelle({ kind: "session.second_opinion_late", requestId: C, seq: 4, bytes: 10 }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "vorbereitet", request: requestB }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "erledigt" }),
    quelle({ kind: "session.second_opinion", requestId: B, state: "gestartet", targetSessionId: "ziel-b" }),
    quelle({ kind: "session.second_opinion_late", requestId: B, seq: 5, bytes: 20 }),
    quelle({ kind: "session.second_opinion_late", requestId: B, seq: 6, bytes: 30 }),
    quelle({ kind: "session.second_opinion_in", requestId: A, fromSessionId: "quelle" }),
    quelle({ kind: "session.second_opinion_zukunft", requestId: B }),
    fuehrung("session.lead_move_failed", { reason: "nichts in Arbeit" }),
    fuehrung("session.lead_moving", { target: { adapter: "claude" } }),
    fuehrung("session.lead_moving", { target: newTarget }),
    fuehrung("session.lead_moving", { target: newTarget }),
    fuehrung("session.lead_move_failed", { reason: "hub_restart_before_launch" }),
    fuehrung("session.lead_moved", { to: "ziel-f" }),
  ];
}

describe("Aufträge und Führung aus dem Journal falten (EPIC-P117 T117.7, ADR-0155)", () => {
  it("Altbestand ohne Verknüpfung führt sich selbst: keine Aufträge, Führung leading, null unlesbar", () => {
    seq = 0;
    const altbestand = [
      ev("s1", "system", { kind: "session.created", adapter: "dummy", project: "/p" }),
      ev("s1", "user", { kind: "session.prompt", text: "Baue die Suche um" }),
      ev("s1", "tool_use", { name: "Edit" }),
      ev("s1", "assistant", { text: "Ich habe die Suche umgebaut" }),
      // Die Übergabe aus P21 verknüpft zwar zwei Sessions, verschiebt aber keine Führung.
      ev("s1", "system", { kind: "session.handover_out", toSessionId: "s2", adapter: "claude", model: "opus" }),
      ev("s2", "system", { kind: "session.handover_in", fromSessionId: "s1", adapter: "dummy", model: null }),
    ];
    const links = foldSecondOpinions(createSecondOpinionState(), altbestand);
    expect(secondOpinionLinks(links)).toEqual([]);
    expect(unreadableLinks(links)).toBe(0);
    expect(links.unknown).toBe(0);
    expect(foldLead(createLeadState(), altbestand)).toEqual({ state: "leading", ignored: 0, unreadable: 0 });
  });

  it("Vollständiges Replay: zwei Aufträge mit Endzustand, Zähler für Verspätetes, Führung abgegeben", () => {
    const links = foldSecondOpinions(createSecondOpinionState(), quelleStrom());
    expect(secondOpinionLinks(links)).toEqual([
      {
        requestId: A,
        state: "abgebrochen",
        request: requestA,
        targetSessionId: "ziel-a",
        result: null,
        reason: "von der Person abgebrochen",
        late: 1,
      },
      { requestId: B, state: "fertig", request: requestB, targetSessionId: "ziel-b", result: { seq: 7, bytes: 42110 }, reason: null, late: 0 },
    ]);
    expect(unreadableLinks(links)).toBe(0);
    expect(links.unknown).toBe(0);
    expect(foldLead(createLeadState(), quelleStrom())).toEqual({ state: "moved", ignored: 0, unreadable: 0 });
  });

  it("Vollständiges Replay: Führung wechselt, scheitert sicher, wechselt neu und kommt an", () => {
    seq = 0;
    const strom = [
      fuehrung("session.lead_moving", { target: newTarget }),
      fuehrung("session.lead_move_failed", { reason: "hub_restart_before_launch" }),
      fuehrung("session.lead_moving", { target: { kind: "existing", sessionId: "ziel-f" } }),
      fuehrung("session.lead_moved", { to: "ziel-f" }),
      fuehrung("session.lead_arrived", { from: "ziel-f" }),
    ];
    expect(foldLead(createLeadState(), strom)).toEqual({ state: "leading", ignored: 0, unreadable: 0 });
  });

  it("Snapshot plus Rest: an jeder Teilungsstelle tief-gleich zum ganzen Replay — Zustand und abgeleitete Listen", () => {
    const stroeme: [string, NormalizedEvent[]][] = [
      ["Quelle", quelleStrom()],
      ["Ziel", zielStrom()],
      ["Mit Fremdem und Unlesbarem", mischStrom()],
    ];
    for (const [name, strom] of stroeme) {
      const ganz = foldSecondOpinions(createSecondOpinionState(), strom);
      const fuehrungGanz = foldLead(createLeadState(), strom);
      for (let k = 0; k <= strom.length; k++) {
        const first = foldSecondOpinions(createSecondOpinionState(), strom.slice(0, k));
        const snapshot = JSON.parse(JSON.stringify(first)) as typeof first;
        const rest = foldSecondOpinions(snapshot, strom.slice(k));
        expect(rest, `${name} k=${k}`).toEqual(ganz);
        expect(secondOpinionLinks(rest), `${name} k=${k}`).toEqual(secondOpinionLinks(ganz));
        expect(unreadableLinks(rest), `${name} k=${k}`).toBe(unreadableLinks(ganz));
        expect(first, `${name} k=${k} Eingang`).toEqual(snapshot);

        const fuehrungFirst = foldLead(createLeadState(), strom.slice(0, k));
        const fuehrungSnapshot = JSON.parse(JSON.stringify(fuehrungFirst)) as typeof fuehrungFirst;
        expect(foldLead(fuehrungSnapshot, strom.slice(k)), `${name} k=${k} Führung`).toEqual(fuehrungGanz);
        expect(fuehrungFirst, `${name} k=${k} Führung Eingang`).toEqual(fuehrungSnapshot);
      }
    }
  });

  it("Unlesbare Link-Nutzlast erhöht unreadableLinks, wirft nicht und verändert keinen Auftrag", () => {
    seq = 0;
    const strom = [
      quelle({ kind: "session.second_opinion", requestId: B, state: "vorbereitet", request: requestB }),
      quelle({ kind: "session.second_opinion", requestId: B, state: "gestartet", targetSessionId: "ziel-b" }),
      quelle({ kind: "session.second_opinion", requestId: B, state: "erledigt" }),
      quelle({ kind: "session.second_opinion", requestId: "keine-uuid", state: "fertig", result: { bytes: 1 } }),
      quelle({ kind: "session.second_opinion", requestId: B, state: "fertig", result: { seq: 3 } }),
      quelle({ kind: "session.second_opinion_zukunft", requestId: B }),
      quelle({ kind: "session.lead_moving", requestId: F, target: { adapter: "claude" } }),
      quelle({ kind: "session.lead_gesperrt", requestId: F }),
    ];
    const links = foldSecondOpinions(createSecondOpinionState(), strom);
    expect(unreadableLinks(links)).toBe(4);
    expect(links.unknown).toBe(0);
    expect(secondOpinionLinks(links)).toEqual([
      { requestId: B, state: "gestartet", request: requestB, targetSessionId: "ziel-b", result: null, reason: null, late: 0 },
    ]);
    expect(foldLead(createLeadState(), strom)).toEqual({ state: "leading", ignored: 0, unreadable: 2 });
  });

  it("second_opinion_in am Ziel führt keinen Auftrag herbei und gilt nicht als fremde Anfrage", () => {
    seq = 0;
    const strom = [ev("ziel", "system", { kind: "session.second_opinion_in", requestId: A, fromSessionId: "quelle" })];
    const links = foldSecondOpinions(createSecondOpinionState(), strom);
    expect(secondOpinionLinks(links)).toEqual([]);
    expect(links.unknown).toBe(0);
    expect(unreadableLinks(links)).toBe(0);
    // Kaputt bleibt kaputt: die Ankunft ohne Herkunft zählt als unlesbar.
    const kaputt = foldSecondOpinions(createSecondOpinionState(), [ev("ziel", "system", { kind: "session.second_opinion_in", requestId: A })]);
    expect(unreadableLinks(kaputt)).toBe(1);
  });

  it("Ereignis ohne bekannte requestId wird gezählt, nicht geworfen; nach vorbereitet geht es nicht zurück", () => {
    seq = 0;
    const strom = [
      quelle({ kind: "session.second_opinion", requestId: C, state: "gestartet", targetSessionId: "ziel-c" }),
      quelle({ kind: "session.second_opinion_late", requestId: C, seq: 4, bytes: 10 }),
      quelle({ kind: "session.second_opinion", requestId: A, state: "vorbereitet" }),
      quelle({ kind: "session.second_opinion", requestId: A, state: "gestartet", targetSessionId: "ziel-a" }),
      // Eine wiederholte Absicht trägt höchstens die fehlenden Angaben nach, nie den Zustand zurück.
      quelle({ kind: "session.second_opinion", requestId: A, state: "vorbereitet", request: requestA }),
    ];
    const links = foldSecondOpinions(createSecondOpinionState(), strom);
    expect(links.unknown).toBe(2);
    expect(unreadableLinks(links)).toBe(0);
    expect(secondOpinionLinks(links)).toEqual([
      { requestId: A, state: "gestartet", request: requestA, targetSessionId: "ziel-a", result: null, reason: null, late: 0 },
    ]);
  });

  it("Ein neu angelegtes Ziel ist bis lead_arrived gesperrt; ohne die Markierung führt es sich selbst", () => {
    const bisZurAnkunft = foldLead(createLeadState(), zielStrom().slice(0, 3));
    expect(bisZurAnkunft).toEqual({ state: "locked", ignored: 0, unreadable: 0 });
    expect(foldLead(bisZurAnkunft, zielStrom().slice(3))).toEqual({ state: "leading", ignored: 0, unreadable: 0 });
    seq = 0;
    expect(foldLead(createLeadState(), [quelle({ kind: "session.created", adapter: "claude", project: "/p" })])).toEqual({
      state: "leading",
      ignored: 0,
      unreadable: 0,
    });
    seq = 0;
    expect(foldLead(createLeadState(), [quelle({ kind: "session.created", adapter: "claude", lead: { requestId: "x" } })])).toEqual({
      state: "leading",
      ignored: 0,
      unreadable: 1,
    });
  });

  it("Führungs-Ereignisse ohne Wirkung werden ignoriert und gezählt; ein Fehlschlag nach lead_moved gibt die Quelle frei", () => {
    const strom = mischStrom();
    // lead_move_failed im Leerlauf und die zweite lead_moving ändern nichts; die moving-Zeile ohne kind ist unlesbar.
    const ohneVerbuchung = foldLead(createLeadState(), strom.slice(0, -1));
    expect(ohneVerbuchung).toEqual({ state: "leading", ignored: 2, unreadable: 1 });
    expect(foldLead(ohneVerbuchung, strom.slice(-1))).toEqual({ state: "moved", ignored: 2, unreadable: 1 });
    seq = 0;
    const freigabe = [
      fuehrung("session.lead_moving", { target: newTarget }),
      fuehrung("session.lead_moved", { to: "ziel-f" }),
      fuehrung("session.lead_move_failed", { reason: "hub_restart_before_launch" }),
      fuehrung("session.lead_reclaimed", {}),
    ];
    // ADR-0155 §4: Scheitert Schritt 5 nach dem Verbuchen, ist die Quelle wieder frei; Reclaim ohne Abgabe hat nichts frei zu geben.
    expect(foldLead(createLeadState(), freigabe)).toEqual({ state: "leading", ignored: 1, unreadable: 0 });
  });

  it("K5: ein verstümmeltes Verknüpfungs-Ereignis zählt als unlesbar statt still zu fehlen", () => {
    seq = 0;
    const verstümmelt = (payload: Record<string, unknown>): NormalizedEvent => ({
      ...quelle(payload),
      blobRef: `sha256:${"c".repeat(64)}`,
    });
    const strom = [
      fuehrung("session.lead_moving", { target: newTarget }),
      verstümmelt({ truncated: true, bytes: 5120, preview: `{"kind":"session.lead_move_failed","requestId":"${F}","reason":"` }),
      verstümmelt({ truncated: true, bytes: 5120, preview: `{"kind":"session.second_opinion","requestId":"${A}","state":"fertig"` }),
      verstümmelt({ truncated: true, bytes: 5120, preview: '{"kind":"session.prompt","text":"… session.lead_moved …' }),
      verstümmelt({ truncated: true, bytes: 5120, preview: '{"kind":"session.handover_out","toSessionId":"ziel' }),
    ];
    // Jede Faltung zählt nur ihre eigene Familie; die Führung bleibt beim letzten lesbaren Stand.
    expect(foldLead(createLeadState(), strom)).toEqual({ state: "moving", ignored: 0, unreadable: 1 });
    const links = foldSecondOpinions(createSecondOpinionState(), strom);
    expect(unreadableLinks(links)).toBe(1);
    expect(links.unknown).toBe(0);
    expect(secondOpinionLinks(links)).toEqual([]);
  });
});

/** EPIC-P117 T117.13 (ADR-0155 §4 „Führung“): was zur Kette einer Session gehört — die Rückkehr der Führung geht nur dorthin. */
describe("Die Kette einer Session (EPIC-P117 T117.13)", () => {
  const D = "d1e2f3a4-5b6c-4d7e-8f9a-0b1c2d3e4f5a";
  const glied = (id: string, handoverFrom: string | null = null) => ({ id, handoverFrom });

  it("ohne Verknüpfung steht die Session allein; A→B verbindet in beide Richtungen", () => {
    expect([...chainOf(A, [glied(A), glied(B)])]).toEqual([A]);
    expect(chainOf(A, [glied(A), glied(B, A)])).toEqual(new Set([A, B]));
    expect(chainOf(B, [glied(A), glied(B, A)])).toEqual(new Set([A, B]));
  });

  it("A→B→C ist eine Kette: die Rückkehr C→A gehört dazu, Fremdes nicht", () => {
    const kette = [glied(A), glied(B, A), glied(C, B), glied(D)];
    expect(chainOf(C, kette)).toEqual(new Set([A, B, C]));
    expect(chainOf(A, kette)).toEqual(new Set([A, B, C]));
    expect(chainOf(D, kette)).toEqual(new Set([D]));
  });

  it("ein Kreis in handoverFrom wird einmal besucht, statt endlos zu laufen", () => {
    expect(chainOf(A, [glied(A, B), glied(B, A), glied(C)])).toEqual(new Set([A, B]));
    expect(chainOf(A, [glied(A, A)])).toEqual(new Set([A]));
  });
});
