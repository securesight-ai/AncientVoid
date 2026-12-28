import { describe, expect, it } from "vitest";
import { nextWaiting, waitingRefs } from "../../src/app/next-question.ts";

/** EPIC-P128 T128.12, AC-P128-12: Alt+J geht die wartenden Sessions der Reihe nach durch. */
const remote = (id: string | null | undefined) => (id && id !== "hub" ? id : null);
const refs = waitingRefs(
  [
    { sessionId: "b", createdAt: "2026-12-28T10:00:00Z", status: "pending" },
    { sessionId: "a", createdAt: "2026-12-28T09:00:00Z", status: "pending" },
    { sessionId: "a", createdAt: "2026-12-28T11:00:00Z", status: "pending" },
    { sessionId: "y", createdAt: "2026-12-28T07:00:00Z", status: "pending" },
    { sessionId: "x", createdAt: "2026-12-28T08:00:00Z", status: "approved" },
  ],
  [
    { id: "a", hostId: "hub", status: "waiting_approval" },
    { id: "a", hostId: "fern", status: "waiting_approval" },
    { id: "alt", hostId: "fern", status: "waiting_approval", archived: true },
    { id: "y", hostId: null, status: "running" },
  ],
  remote,
);

describe("Nächste offene Frage", () => {
  it("älteste zuerst, schon Beantwortetes nicht, jede Session einmal, gleiche Nummer auf anderem Rechner zählt extra", () => {
    expect(refs).toEqual([{ sessionId: "a", hostId: null }, { sessionId: "b", hostId: null }, { sessionId: "a", hostId: "fern" }]);
  });
  it("läuft reihum und beginnt sonst vorn", () => {
    expect(nextWaiting(refs, refs[0]!)).toBe(refs[1]);
    expect(nextWaiting(refs, refs[2]!)).toBe(refs[0]);
    expect(nextWaiting(refs, { sessionId: "y", hostId: null })).toBe(refs[0]);
    expect(nextWaiting(refs, null)).toBe(refs[0]);
    expect(nextWaiting([], null)).toBeNull();
  });
});
