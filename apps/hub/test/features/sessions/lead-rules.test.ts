import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { createLeadStand, foldLeadStand, type LeadStand } from "../../../src/features/sessions/domain/session-links.ts";
import { leadRefusal } from "../../../src/features/sessions/application/lead-guard.ts";

/**
 * EPIC-P117 T117.14: die reinen Regeln hinter dem Führungswechsel (ADR-0155 §4) — der Wächter und
 * die Faltung des Standes. Am Manager prüft sie `handover-lead.integration.test.ts`; hier stehen
 * die Fälle, die dort keinen Platz haben.
 */
const R = "b47a6c52-3d1e-4f7a-9b30-5c8e2d41a7f3";
const NEW = { kind: "new", adapter: "hell", model: null } as const;
let seq = 0;
const ev = (kind: string, payload: Record<string, unknown> = {}): NormalizedEvent => ({ seq: ++seq, ts: "2026-12-17T10:00:00.000Z", sessionId: "s", type: "system", summary: kind, payload: { kind, ...payload }, blobRef: null });
const fold = (...events: NormalizedEvent[]): LeadStand => foldLeadStand(createLeadStand(), events);
const stand = (patch: Partial<LeadStand>): LeadStand => ({ ...createLeadStand(), ...patch });

describe("leadRefusal — der Führungswächter (ADR-0155 §4)", () => {
  it("führt: null — sonst ein Satz, der den Grund und den Ausweg nennt", () => {
    expect(leadRefusal(stand({ state: "leading" }))).toBeNull();
    expect(leadRefusal(undefined)).toMatch(/noch nicht aus dem Verlauf gelesen/);
    expect(leadRefusal(stand({ unreadable: 1 }))).toMatch(/unlesbare/);
    expect(leadRefusal(stand({ state: "locked" }))).toMatch(/wartet auf die Ankunft/);
    expect(leadRefusal(stand({ state: "moving", open: { requestId: R, target: NEW } }))).toMatch(/wechselt gerade/);
    expect(leadRefusal(stand({ state: "moving", open: { requestId: R, target: NEW } }), { leadLaunch: R })).toBeNull();
    expect(leadRefusal(stand({ state: "moving", open: { requestId: R, target: NEW } }), { leadLaunch: "anderer" })).toMatch(/wechselt gerade/);
    expect(leadRefusal(stand({ state: "moved", movedTo: "ziel-1" }))).toMatch(/an Session ziel-1 abgegeben/);
    expect(leadRefusal(stand({ state: "moved", movedTo: "ziel-1" }), { targetMissing: () => true })).toMatch(/Status unklar.*reclaim/);
    expect(leadRefusal(stand({ state: "moved", movedTo: "ziel-1" }), { targetMissing: () => false })).not.toMatch(/Status unklar/);
  });

  it("ein technisches Ziel nimmt nach seinem ersten Start nichts mehr an — davor darf es gestartet werden", () => {
    expect(leadRefusal(stand({ technical: true }))).toBeNull();
    expect(leadRefusal(stand({ technical: true, launched: true }))).toMatch(/technisches Ziel/);
    expect(leadRefusal(stand({ technical: true, launched: true }), { leadLaunch: R })).toMatch(/technisches Ziel/);
  });
});

describe("foldLeadStand — Führung, Auftrag, Ziel und Start aus dem Journal (K7)", () => {
  const strom = [
    ev("session.created", { adapter: "hell", lead: { requestId: R } }),
    ev("session.lead_moving", { requestId: R, target: NEW, contentHash: "a".repeat(64) }),
    ev("session.started"),
    ev("session.lead_arrived", { requestId: R, from: "q" }),
    ev("session.lead_moved", { requestId: R, to: "n" }),
  ];
  it("ein Ziel ohne lead_arrived ist gesperrt, die Ankunft hebt die Sperre, die Abgabe nennt das Ziel", () => {
    const ziel = fold(strom[0]!);
    expect(ziel).toMatchObject({ state: "locked", createdFor: R, launched: false, technical: false });
    expect(fold(...strom.slice(0, 2))).toMatchObject({ state: "moving", open: { requestId: R, target: NEW }, launched: false });
    expect(fold(...strom.slice(0, 3))).toMatchObject({ state: "moving", launched: true });
    expect(fold(...strom.slice(0, 4))).toMatchObject({ state: "leading" });
    expect(fold(...strom)).toMatchObject({ state: "moved", movedTo: "n", launched: true });
  });
  it("Snapshot plus Rest ergibt tief-gleich das ganze Replay; eine technische Session bleibt erkannt, ein Führungsziel zählt nicht als technical", () => {
    const technical = ev("session.created", { adapter: "hell", technical: "second_opinion" });
    const ganz = fold(technical, ...strom);
    expect(foldLeadStand(fold(technical, ...strom.slice(0, 2)), strom.slice(2))).toEqual(ganz);
    expect(ganz).toMatchObject({ technical: true });
    expect(fold(...strom).technical).toBe(false);
  });
});
