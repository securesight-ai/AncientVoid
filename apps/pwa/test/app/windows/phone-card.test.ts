import { describe, expect, it } from "vitest";
import type { SessionStand, SideStatus } from "@ancientvoid/contracts";
import { describe as describeCard } from "../../../src/app/windows/phone-card.ts";
import type { SessionRecord } from "../../../src/app/api.ts";

/** EPIC-P123 T123.7 (AC-P123-13): die Handy-Karte einer Session trägt Zustand und Nebenstatus — die Marke zeichnet PhoneWindows. */
const session = (id: string, extra: Partial<SessionRecord> = {}): SessionRecord => ({
  id,
  adapter: "codex",
  project: "/p/alpha",
  worktreeSha: null,
  status: "idle",
  createdAt: "2026-12-24T11:00:00.000Z",
  model: null,
  budgetUsd: null,
  adapterVersion: "1",
  lastSeq: 1,
  costUsd: 0,
  updatedAt: "2026-12-24T11:00:00.000Z",
  tokensEst: 0,
  parkReason: null,
  ...extra,
});

const side: SideStatus = {
  kinds: ["background"],
  stories: [{ kind: "background", id: "job:build", label: "Build läuft", origin: "agent", since: "2026-12-24T11:59:00.000Z", next: null, running: false, unknownKind: null }],
  ended: [],
};

describe("Fensterkarte am Handy", () => {
  it("eine Session mit Hintergrundläufen: Zustand „arbeitet“ und ihr Nebenstatus für die Marke", () => {
    const card = describeCard("#/sessions/abc", { sessions: [session("abc", { status: "working", sideStatus: side })], questionSessions: [] });
    expect(card.state).toBe("arbeitet");
    expect(card.side).toBe(side);
  });

  it("ohne Nebenstatus oder ohne Session: keine Marke", () => {
    expect(describeCard("#/sessions/abc", { sessions: [session("abc")], questionSessions: [] }).side).toBeNull();
    expect(describeCard("#/sessions/abc", { sessions: [], questionSessions: [] }).side).toBeNull();
    // Seiten- und App-Karten tragen nie eine Session-Marke.
    expect(describeCard("#/swarms", { sessions: [session("abc", { sideStatus: side })], questionSessions: [] }).side).toBeNull();
  });

  it("EPIC-P123 T123.5: das Etikett der Session sagt mehr als der Ausführungszustand; fehlt es, gilt der Zustand", () => {
    const stand = (label: SessionStand["label"], group: SessionStand["group"]): SessionStand => ({ group, label, source: "git", measuredAt: "2026-12-24T11:00:00.000Z" });
    // Die Worte kommen aus dem Katalog der App, in der Sprache des Tests; nur der Zustand ist fest deutsch.
    expect(describeCard("#/sessions/abc", { sessions: [session("abc", { stand: stand("no-pr", "unfinished") })], questionSessions: [] }).state).toMatch(/^(ohne PR|no PR)$/);
    expect(describeCard("#/sessions/abc", { sessions: [session("abc", { stand: stand("workdir-missing", "blocked") })], questionSessions: [] }).state).toMatch(/^(Arbeitsordner fehlt|Workdir missing)$/);
    expect(describeCard("#/sessions/abc", { sessions: [session("abc", { status: "working", stand: stand("working", "running") })], questionSessions: [] }).state).toMatch(/^(arbeitet|working)$/);
    expect(describeCard("#/sessions/abc", { sessions: [session("abc", { status: "parked" })], questionSessions: [] }).state).toBe("pausiert");
    // „Du bist dran“ gewinnt vor dem Etikett.
    expect(describeCard("#/sessions/abc", { sessions: [session("abc", { status: "waiting_approval", stand: stand("approval", "blocked") })], questionSessions: [] }).state).toMatch(/^(Du bist dran|Your turn)$/);
  });
});
