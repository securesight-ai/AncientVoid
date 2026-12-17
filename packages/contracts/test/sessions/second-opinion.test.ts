import { describe, expect, it } from "vitest";
import {
  LEAD_STATES,
  LeadCreated,
  LeadEvent,
  MAX_EVENT_PAYLOAD_BYTES,
  SECOND_OPINION_FINAL,
  SECOND_OPINION_KINDS,
  SECOND_OPINION_STATES,
  SecondOpinionLinkEvent,
  SecondOpinionRequest,
  basicFeatures,
} from "../../src/index.ts";

const requestId = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
const fremdId = "b47a1e9c-2d3f-4a5b-9c6d-7e8f9a0b1c2d";
const contentHash = "0123456789abcdef".repeat(4);

const request = (over: Record<string, unknown> = {}) => ({
  requestId,
  sourceSessionId: "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f",
  kind: "diff",
  subject: { baseRef: "main", headSha: "31172f3" },
  adapter: "claude",
  model: "opus",
  blind: true,
  contentHash,
  actor: "jan",
  createdAt: "2026-12-17T10:00:00.000Z",
  ...over,
});

describe("Zweitmeinungs-Auftrag (EPIC-P117 T117.7, ADR-0155 §1/§3)", () => {
  it("kennt Nachricht und Diff als Bezug und fünf Zustände, drei davon Endzustände", () => {
    expect(SECOND_OPINION_KINDS).toEqual(["message", "diff"]);
    expect(SECOND_OPINION_STATES).toEqual(["vorbereitet", "gestartet", "fertig", "fehlgeschlagen", "abgebrochen"]);
    expect(SECOND_OPINION_FINAL).toEqual(["fertig", "fehlgeschlagen", "abgebrochen"]);
    for (const state of SECOND_OPINION_FINAL) expect(SECOND_OPINION_STATES).toContain(state);
  });

  it("nimmt einen wohlgeformten Auftrag an — als Diff und als Nachricht, mit und ohne Modell", () => {
    const diff = SecondOpinionRequest.parse(request());
    expect(diff).toEqual(request());
    const message = SecondOpinionRequest.parse(request({ kind: "message", subject: { seq: 42 }, model: null, blind: false }));
    expect(message).toMatchObject({ kind: "message", subject: { seq: 42 }, model: null, blind: false });
  });

  it("lehnt kaputte UUID, kaputten Hash, leeren oder zu langen Adapter und Bezug ohne passende Art ab", () => {
    const bad = [
      { requestId: "keine-uuid" },
      { requestId: "" },
      { contentHash: contentHash.slice(1) },
      { contentHash: contentHash.toUpperCase() },
      { contentHash: `sha256:${contentHash}` },
      { adapter: "" },
      { adapter: "x".repeat(201) },
      { kind: "message", subject: { baseRef: "main", headSha: "31172f3" } },
      { kind: "diff", subject: { seq: 42 } },
      { kind: "antwort", subject: { seq: 42 } },
      { model: "" },
      { createdAt: "heute" },
    ];
    for (const over of bad) expect(SecondOpinionRequest.safeParse(request(over)).success, JSON.stringify(over)).toBe(false);
    for (const over of [{ adapter: "x".repeat(200) }, { model: "m".repeat(200) }]) {
      expect(SecondOpinionRequest.safeParse(request(over)).success, JSON.stringify(over)).toBe(true);
    }
  });

  it("nimmt die Ereignisse an Quelle und Ziel an; was nicht gesetzt ist, fehlt", () => {
    const vorbereitet = SecondOpinionLinkEvent.parse({ kind: "session.second_opinion", requestId, state: "vorbereitet", request: request() });
    expect(vorbereitet).toEqual({ kind: "session.second_opinion", requestId, state: "vorbereitet", request: request() });
    const fertig = SecondOpinionLinkEvent.parse({
      kind: "session.second_opinion",
      requestId,
      state: "fertig",
      targetSessionId: "ziel",
      result: { blobRef: `sha256:${contentHash}`, seq: 7, bytes: 42110 },
    });
    expect(Object.keys(fertig).sort()).toEqual(["kind", "requestId", "result", "state", "targetSessionId"]);
    expect(SecondOpinionLinkEvent.parse({ kind: "session.second_opinion_late", requestId, seq: 9, bytes: 1200 })).toEqual({
      kind: "session.second_opinion_late",
      requestId,
      seq: 9,
      bytes: 1200,
    });
    expect(SecondOpinionLinkEvent.parse({ kind: "session.second_opinion_in", requestId, fromSessionId: "quelle" })).toEqual({
      kind: "session.second_opinion_in",
      requestId,
      fromSessionId: "quelle",
    });
  });

  it("duldet unbekannte Zusatzfelder (künftig additiv) und wirft sie nicht weg", () => {
    const parsed = SecondOpinionLinkEvent.safeParse({ kind: "session.second_opinion", requestId, state: "gestartet", kuenftig: { a: 1 } });
    expect(parsed.success).toBe(true);
  });

  it("lehnt ungültige Zustände, kaputte IDs, fehlende Bytes, fremde Absicht und unbekannte Link-Arten ab", () => {
    const bad = [
      { kind: "session.second_opinion", requestId, state: "erledigt" },
      { kind: "session.second_opinion", requestId: "keine-uuid", state: "gestartet" },
      { kind: "session.second_opinion", requestId, state: "fertig", result: { seq: 7 } },
      { kind: "session.second_opinion", requestId, state: "fertig", result: { bytes: -1 } },
      { kind: "session.second_opinion", requestId, state: "vorbereitet", request: request({ requestId: fremdId }) },
      { kind: "session.second_opinion_late", requestId, seq: 9 },
      { kind: "session.second_opinion_in", requestId },
      { kind: "session.second_opinion_in", requestId, fromSessionId: "" },
      { kind: "session.second_opinion_zukunft", requestId },
      { kind: "session.handover_out", requestId, state: "fertig" },
      { requestId, state: "fertig" },
    ];
    for (const payload of bad) expect(SecondOpinionLinkEvent.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
  });

  it("Ein Auftrag samt Absicht bleibt klein (K5) — auch in der größten Form, die das Schema annimmt", () => {
    const parsed = SecondOpinionLinkEvent.parse({
      kind: "session.second_opinion",
      requestId,
      state: "vorbereitet",
      request: request({ adapter: "a".repeat(200), model: "m".repeat(200), actor: "j".repeat(120), subject: { baseRef: "r".repeat(200), headSha: "h".repeat(40) } }),
    });
    expect(Buffer.byteLength(JSON.stringify(parsed))).toBeLessThan(MAX_EVENT_PAYLOAD_BYTES);
  });
});

describe("Führung einer Session (ADR-0155 §4)", () => {
  it("kennt führt, wechselt, abgegeben und gesperrt", () => {
    expect(LEAD_STATES).toEqual(["leading", "moving", "moved", "locked"]);
  });

  it("nimmt die fünf Führungs-Ereignisse an — neues Ziel und Rückkehr", () => {
    const ok = [
      { kind: "session.lead_moving", requestId, target: { kind: "new", adapter: "claude", model: "opus" } },
      { kind: "session.lead_moving", requestId, target: { kind: "new", adapter: "claude", model: null } },
      { kind: "session.lead_moving", requestId, target: { kind: "existing", sessionId: "s" } },
      { kind: "session.lead_moved", requestId, to: "ziel" },
      { kind: "session.lead_arrived", requestId, from: "quelle" },
      { kind: "session.lead_move_failed", requestId, reason: "hub_restart_before_target" },
      { kind: "session.lead_reclaimed", requestId },
    ];
    for (const payload of ok) {
      expect(LeadEvent.safeParse(payload).success, JSON.stringify(payload)).toBe(true);
      expect(LeadEvent.parse(payload)).toEqual(payload);
    }
  });

  it("lehnt ein Ziel ohne kind, eine unbekannte Zielart und einen Fehlschlag ohne Grund ab", () => {
    const bad = [
      { kind: "session.lead_moving", requestId, target: { adapter: "claude", model: "opus" } },
      { kind: "session.lead_moving", requestId, target: { kind: "fleet", sessionId: "s" } },
      { kind: "session.lead_moving", requestId, target: { kind: "new", model: "opus" } },
      { kind: "session.lead_moving", requestId, target: { kind: "existing" } },
      { kind: "session.lead_moving", requestId },
      { kind: "session.lead_moved", requestId },
      { kind: "session.lead_arrived", requestId, from: "" },
      { kind: "session.lead_move_failed", requestId },
      { kind: "session.lead_reclaimed", requestId: "keine-uuid" },
      { kind: "session.lead_gesperrt", requestId },
    ];
    for (const payload of bad) expect(LeadEvent.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
    expect(LeadEvent.safeParse({ kind: "session.lead_moved", requestId, to: "ziel", kuenftig: true }).success).toBe(true);
  });

  it("LeadCreated: ein Ziel trägt an session.created die requestId seiner Führung", () => {
    expect(LeadCreated.parse({ requestId })).toEqual({ requestId });
    expect(LeadCreated.safeParse({ requestId: "keine-uuid" }).success).toBe(false);
    expect(LeadCreated.safeParse({}).success).toBe(false);
    expect(LeadCreated.safeParse({ requestId, kuenftig: true }).success).toBe(true);
  });
});

describe("HarnessFeatures.isolatedReview (ADR-0155 §3)", () => {
  // Zur Laufzeit streut `basicFeatures` Überschreibungen ungeprüft — der Beweis für das Feld ist die Typebene:
  // ohne `isolatedReview` in `HarnessFeatures` ist dieser Fall bei `tsc` rot (TS2353, TS2339).
  it("fehlt standardmäßig — fehlend heißt aus — und ist nur mit true an", () => {
    expect("isolatedReview" in basicFeatures()).toBe(false);
    expect("isolatedReview" in basicFeatures({ modelSwitch: true })).toBe(false);
    expect(basicFeatures({ isolatedReview: true }).isolatedReview).toBe(true);
    expect(basicFeatures({ isolatedReview: false }).isolatedReview).toBe(false);
  });
});
