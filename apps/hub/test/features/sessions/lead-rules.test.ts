import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { createLeadStand, foldLeadStand, type LeadStand } from "../../../src/features/sessions/domain/session-links.ts";
import { leadRefusal } from "../../../src/features/sessions/application/lead-guard.ts";
import { launchReport, planLeadRecovery, type LeadTargetInspection } from "../../../src/features/sessions/application/lead-recover.ts";

/**
 * EPIC-P117 T117.14: die reinen Regeln hinter dem Führungswechsel (ADR-0155 §4 und seine Crashfälle) —
 * der Wächter, das Lesen des Start-Berichts und der Ausgleichplan. Am Manager prüft sie
 * `handover-lead.integration.test.ts`; hier stehen die Fälle, die dort keinen Platz haben.
 */
const R = "b47a6c52-3d1e-4f7a-9b30-5c8e2d41a7f3";
const NEW = { kind: "new", adapter: "hell", model: null } as const;
let seq = 0;
const ev = (kind: string, payload: Record<string, unknown> = {}): NormalizedEvent => ({ seq: ++seq, ts: "2026-12-17T10:00:00.000Z", sessionId: "s", type: "system", summary: kind, payload: { kind, ...payload }, blobRef: null });
const fold = (...events: NormalizedEvent[]): LeadStand => foldLeadStand(createLeadStand(), events);
const stand = (patch: Partial<LeadStand>): LeadStand => ({ ...createLeadStand(), ...patch });
const target = (patch: Partial<LeadTargetInspection> = {}): LeadTargetInspection => ({ id: "t", found: true, fresh: true, stand: fold(), running: false, launch: null, ...patch });
const request = { requestId: R, newTarget: true, to: null };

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

describe("launchReport — was das Ziel nach seiner Start-Anmeldung gemeldet hat", () => {
  const marker = ev("session.lead_moving", { requestId: R, target: NEW });
  it("zählt erst nach der Anmeldung: gestartet, gescheitert, nur versucht, nichts", () => {
    expect(launchReport([ev("session.started"), ev("session.lead_moving", { requestId: R, target: NEW })])).toBe("unreported"); // vor der Anmeldung gezählt: nichts
    expect(launchReport([marker, ev("session.prompt"), ev("session.started")])).toBe("started");
    expect(launchReport([marker, ev("session.continued")])).toBe("started");
    expect(launchReport([marker, ev("session.prompt"), ev("session.steer", { steerKind: "prompt", ok: true })])).toBe("started");
    expect(launchReport([marker, ev("session.prompt"), ev("session.steer", { steerKind: "prompt", ok: false })])).toBe("failed");
    expect(launchReport([marker, ev("session.start_failed")])).toBe("failed");
    expect(launchReport([marker, ev("session.prompt")])).toBe("unconfirmed");
    expect(launchReport([marker])).toBe("unreported");
    expect(launchReport([ev("session.started")])).toBeNull();
  });
});

describe("planLeadRecovery — die Crash-Tabelle (ADR-0155)", () => {
  const moving = stand({ state: "moving", open: { requestId: R, target: NEW } });
  const booked = stand({ state: "moved", movedTo: "t" });
  const failed = (reason: string, archive = true) => ({ kind: "failed", requestId: R, reason, archive, to: "t" });
  it("kein Ziel, Ziel nie gestartet, Start angemeldet ohne Meldung: sicher gescheitert, die Quelle ist frei", () => {
    expect(planLeadRecovery(moving, request, target({ found: false, id: null }))).toEqual({ ...failed("hub_restart_before_target", false), to: null });
    expect(planLeadRecovery(moving, { ...request, newTarget: false }, target({ found: false, id: null }))).toEqual({ ...failed("hub_restart_before_launch", false), to: null });
    expect(planLeadRecovery(moving, request, target({ stand: fold(ev("session.created", { lead: { requestId: R } })) }))).toEqual(failed("hub_restart_before_launch"));
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: fold(ev("session.created", { lead: { requestId: R } })) }))).toEqual(failed("hub_restart_before_launch"));
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: fold(ev("session.lead_moving", { requestId: R, target: NEW })), launch: "unreported" }))).toEqual(failed("hub_restart_during_launch"));
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: fold(ev("session.lead_moving", { requestId: R, target: NEW })), launch: "failed" }))).toEqual(failed("target_start_failed"));
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ fresh: false, stand: fold(ev("session.lead_moving", { requestId: R, target: NEW })) }))).toEqual(failed("hub_restart_during_launch", false));
  });
  it("gestartet oder adoptiert: die Ankunft wird nachgetragen; ohne Ordnung im Journal bleibt es unklar — beide gesperrt", () => {
    const marked = fold(ev("session.lead_moving", { requestId: R, target: NEW }));
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: marked, launch: "started" }))).toEqual({ kind: "arrive", requestId: R, to: "t" });
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: marked, launch: "unconfirmed" }))).toEqual({ kind: "arrive", requestId: R, to: "t" });
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: marked, running: true }))).toEqual({ kind: "arrive", requestId: R, to: "t" });
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ found: false }))).toMatchObject({ kind: "unclear", detail: expect.stringMatching(/nicht auffindbar/) });
    expect(planLeadRecovery(moving, request, target({ stand: fold() }))).toMatchObject({ kind: "unclear" }); // das Ziel führt, die Quelle hat aber nicht verbucht
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: stand({ unreadable: 1 }) }))).toMatchObject({ kind: "unclear" });
    expect(planLeadRecovery(moving, request, target({ stand: marked, launch: "started" }))).toMatchObject({ kind: "unclear" });
    expect(planLeadRecovery(booked, null, target())).toMatchObject({ kind: "unclear" });
  });
  it("eine Quelle, die weder wechselt noch abgegeben hat, hat nichts auszugleichen; ein angekommenes Ziel auch nicht", () => {
    expect(planLeadRecovery(stand({ state: "leading" }), request, target())).toEqual({ kind: "none" });
    expect(planLeadRecovery(booked, { ...request, to: "t" }, target({ stand: fold(ev("session.lead_arrived", { requestId: R, from: "q" })) }))).toEqual({ kind: "none" });
  });
});
