import { describe, expect, it } from "vitest";
import type { SideStatus } from "@ancientvoid/contracts";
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
});
