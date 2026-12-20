import { describe, expect, it } from "vitest";
import { lastKnownAt, leadChain, leadOf, leadQuiet } from "../../../src/features/session/domain/lead.ts";
import type { SessionEvent } from "../../../src/features/session/domain/session-event.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): die Faltung der Führung in der PWA — dieselben Ereignisse wie im Hub
 * (`foldLead`). Am echten Hub prüft sie `handover-lead.integration.test.ts`, hier die Lesart der App.
 */
const ev = (kind: string, payload: Record<string, unknown> = {}): SessionEvent => ({
  seq: 0, ts: "2026-12-17T10:00:00.000Z", sessionId: "s", type: "system", summary: kind, payload: { kind, ...payload }, blobRef: null,
});
const lead = (...events: SessionEvent[]) => leadOf(events, { handoverFrom: null });

describe("leadOf — die Führung aus dem Verlauf (ADR-0155 §4)", () => {
  it("ohne Führungs-Ereignis führt die Session selbst und gehört zu keiner Kette", () => {
    expect(lead(ev("session.created", { adapter: "dummy" }), ev("user", { kind: "session.prompt", text: "los" }))).toEqual({
      state: "leading", movedTo: null, unreadable: 0, linked: false, chain: false,
    });
  });

  it("EPIC-P119 T119.5: eine einfache Übergabe verknüpft, ist aber keine Führungskette — die Kette tragen nur Führungs-Ereignisse oder eine Geburt mit Führung", () => {
    const uebergabe = leadOf([ev("session.created", { adapter: "pi" }), ev("session.handover_in", { fromSessionId: "q", adapter: "pi" })], { handoverFrom: "q" });
    expect(uebergabe).toEqual({ state: "leading", movedTo: null, unreadable: 0, linked: true, chain: false });
    expect(lead(ev("session.created", { adapter: "dummy", lead: { requestId: "r" } }))).toMatchObject({ state: "locked", chain: true });
    expect(lead(ev("session.lead_arrived", { requestId: "r", from: "q" }))).toMatchObject({ state: "leading", chain: true });
    // Auch ein unlesbares Führungs-Ereignis belegt die Kette — der Stand bleibt unklar, die Kette verschwindet nicht.
    expect(lead(ev("session.lead_moved", { truncated: true }))).toMatchObject({ unreadable: 1, chain: true });
  });

  it("ein frisch angelegtes Ziel ist gesperrt, bis die Führung ankommt — dann führt es und bleibt verknüpft", () => {
    const ziel = [ev("session.created", { adapter: "dummy", lead: { requestId: "r" } })];
    expect(lead(...ziel)).toMatchObject({ state: "locked", linked: true });
    expect(lead(...ziel, ev("session.lead_arrived", { requestId: "r", from: "q" }))).toMatchObject({ state: "leading", linked: true });
  });

  it("die Quelle wechselt, gibt an ein Ziel ab und führt nach der Rückholung wieder", () => {
    const moving = lead(ev("session.lead_moving", { requestId: "r", target: { kind: "new", adapter: "dummy", model: null } }));
    expect(moving).toMatchObject({ state: "moving" });
    expect(lead(ev("session.lead_moved", { requestId: "r", to: "b" }))).toMatchObject({ state: "moved", movedTo: "b" });
    expect(lead(ev("session.lead_moved", { requestId: "r", to: "b" }), ev("session.lead_reclaimed", { requestId: "r" }))).toMatchObject({ state: "leading" });
  });

  it("ein gescheiterter Wechsel gibt die Quelle frei; eine Session mit Quellverweis ist verknüpft", () => {
    expect(lead(ev("session.lead_moving", { requestId: "r" }), ev("session.lead_move_failed", { requestId: "r", reason: "x" }))).toMatchObject({ state: "leading", linked: true });
    expect(leadOf([], { handoverFrom: "q" })).toMatchObject({ state: "leading", linked: true });
  });

  it("abgeschnittene und unbekannte Führungs-Ereignisse sind unlesbar — die Führung bleibt unklar, wird nicht geraten", () => {
    expect(lead(ev("session.lead_moved", { truncated: true }))).toMatchObject({ unreadable: 1, state: "leading" });
    expect(lead(ev("session.lead_moved", { requestId: "r", to: "b" }), ev("session.lead_unbekannt", { requestId: "r" }))).toMatchObject({ unreadable: 1 });
  });
});

describe("lastKnownAt — die Zeit des jüngsten bekannten Ereignisses (EPIC-P117 T117.21, ADR-0155 §5)", () => {
  it("ist die Hub-Zeit des letzten Ereignisses, nicht die Uhr des Geräts; ohne lesbares Ereignis gibt es keinen Stand", () => {
    expect(lastKnownAt([{ ts: "2026-12-17T10:00:00.000Z" }, { ts: "2026-12-17T10:05:00.000Z" }])).toBe("2026-12-17T10:05:00.000Z");
    expect(lastKnownAt([])).toBeNull();
    expect(lastKnownAt([{ ts: "vorhin" }])).toBeNull();
  });
});

describe("leadChain und leadQuiet", () => {
  it("die Kette folgt handoverFrom in beide Richtungen: A→B→C ist eine Kette, Fremde bleiben draußen", () => {
    const all = [
      { id: "a", handoverFrom: null }, { id: "b", handoverFrom: "a" }, { id: "c", handoverFrom: "b" }, { id: "x", handoverFrom: null },
    ];
    expect([...leadChain("b", all)].sort()).toEqual(["a", "b", "c"]);
    expect([...leadChain("c", all)].sort()).toEqual(["a", "b", "c"]);
    expect([...leadChain("x", all)]).toEqual(["x"]);
  });

  it("ruhig ist eine Session ohne laufenden Zug — nur dann darf die Führung wechseln", () => {
    for (const status of ["idle", "stopped", "error", "interrupted"]) expect(leadQuiet(status), status).toBe(true);
    for (const status of ["starting", "working", "waiting_approval", "stopping"]) expect(leadQuiet(status), status).toBe(false);
  });
});
