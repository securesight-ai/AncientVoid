import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { TECHNICAL_TARGET_DETAILS, internalArgsRefusal, onceSession, technicalTarget } from "../../../src/features/sessions/domain/technical-target.ts";

/**
 * Das eine Prädikat „technisches Ziel“ (EPIC-P117 T117.10, ADR-0155 §3/§4): T117.4 (keine Einmalwahl),
 * T117.9 (keine Zweitmeinung einer Zweitmeinung) und der Wächter der Einmal-Session lesen denselben
 * Satz aus dem Journal (K7) — statt drei Erkennungen.
 */
const A = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";

let seq = 0;
const system = (payload: Record<string, unknown>, extra: Partial<NormalizedEvent> = {}): NormalizedEvent => ({
  seq: ++seq,
  ts: "2026-12-17T10:00:00.000Z",
  sessionId: "s",
  type: "system",
  summary: typeof payload.kind === "string" ? payload.kind : "",
  payload,
  blobRef: null,
  ...extra,
});
const erstellt = (payload: Record<string, unknown> = {}) => system({ kind: "session.created", adapter: "claude", ...payload });

describe("technisches Ziel — ein Prädikat aus dem Journal (EPIC-P117 T117.10, ADR-0155 §3/§4)", () => {
  it("eine gewöhnliche Session ist keins — auch mit Übergabe, Prompten und Antworten", () => {
    const strom = [erstellt({ handoverFrom: "vorher" }), system({ kind: "session.prompt", text: "hallo" }), system({ kind: "session.handover_in", from: "vorher" })];
    expect(onceSession(strom)).toBe(false);
    expect(technicalTarget(strom)).toBe(false);
    expect(onceSession([])).toBe(false);
  });

  it("ein Zweitmeinungs-Ziel: `session.created` trägt `technical` — Einmal-Session und technisches Ziel", () => {
    const strom = [erstellt({ technical: "second_opinion", requestId: A }), system({ kind: "session.prompt", text: "…" })];
    expect(onceSession(strom)).toBe(true);
    expect(technicalTarget(strom)).toBe(true);
    // Die Art allein genügt nicht, ein `technical` ohne Art ist auch keins — nur ein gesetztes Merkmal zählt.
    expect(onceSession([erstellt({ technical: null })])).toBe(false);
  });

  it("eine unbekannte Art gilt als technisch — nie still als gewöhnlich (fail-closed)", () => {
    expect(onceSession([erstellt({ technical: "etwas-neues", requestId: A })])).toBe(true);
    expect(technicalTarget([erstellt({ technical: 7 })])).toBe(true);
  });

  it("die Ankunft einer Zweitmeinung macht das Ziel technisch — auch ohne das Merkmal am Anfang", () => {
    const strom = [erstellt(), system({ kind: "session.second_opinion_in", requestId: A, fromSessionId: "quelle" })];
    expect(onceSession(strom)).toBe(true);
    expect(technicalTarget(strom)).toBe(true);
  });

  it("K5: ein ersetztes `session.created` wird am Vorschauteil gelesen, solange das Merkmal darin steht", () => {
    const ersetzt = (preview: string) => system({ truncated: true, bytes: 9000, preview }, { blobRef: "sha256:abc" });
    expect(onceSession([ersetzt('{"kind":"session.created","technical":"second_opinion","requestId":"9f0c')])).toBe(true);
    expect(onceSession([ersetzt('{"kind":"session.created","adapter":"claude","project":"/lang"')])).toBe(false);
    // Ein anderes ersetztes Ereignis besagt nichts.
    expect(onceSession([ersetzt('{"kind":"session.started","technical":"second_opinion"')])).toBe(false);
  });

  it("ein Führungsziel ist technisch, bis die Führung ankommt — aber keine Einmal-Session", () => {
    const gesperrt = [erstellt({ lead: { requestId: A } })];
    expect(technicalTarget(gesperrt)).toBe(true);
    expect(onceSession(gesperrt)).toBe(false);
    const angekommen = [...gesperrt, system({ kind: "session.lead_arrived", requestId: A, from: "quelle" })];
    expect(technicalTarget(angekommen)).toBe(false);
    expect(onceSession(angekommen)).toBe(false);
  });

  it("die Sätze der Ablehnung nennen die Session als technisches Ziel", () => {
    for (const satz of Object.values(TECHNICAL_TARGET_DETAILS)) expect(satz).toMatch(/technisches Ziel/);
  });
});

describe("interne `args` setzt nur der Hub (ADR-0155 §2/§3)", () => {
  const INTERN = /interner Aufruf/;

  it("ohne args, ohne Objekt oder ohne interne Schlüssel gibt es nichts zu beanstanden", () => {
    for (const args of [undefined, null, "x", 3, {}, { permissionMode: "plan" }, { skill: "review" }, { resumeSessionId: "r" }]) {
      expect(internalArgsRefusal(args), JSON.stringify(args) ?? String(args)).toBeNull();
    }
  });

  it("turnModel, oneTurn und secondOpinion werden abgelehnt — alle drei beim Start von außen", () => {
    for (const key of ["turnModel", "oneTurn", "secondOpinion"]) {
      const satz = internalArgsRefusal({ [key]: "x" });
      expect(satz, key).toMatch(INTERN);
      expect(satz, key).toContain(`„${key}“`);
    }
    expect(internalArgsRefusal({ turnModel: "b", oneTurn: true, secondOpinion: { requestId: A } })).toContain("„turnModel“, „oneTurn“, „secondOpinion“");
  });

  it("was dieser Aufruf setzen darf, bleibt draußen — die anderen internen Schlüssel nicht", () => {
    const secondOpinion = { requestId: A, sourceSessionId: "quelle" };
    expect(internalArgsRefusal({ secondOpinion }, "secondOpinion")).toBeNull();
    expect(internalArgsRefusal({ secondOpinion, turnModel: "b" }, "secondOpinion")).toContain("„turnModel“");
    expect(internalArgsRefusal({ secondOpinion }, "oneTurn")).toContain("„secondOpinion“");
  });
});
