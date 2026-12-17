import { describe, expect, it } from "vitest";
import { IsolatedReviewEvent, SESSION_TECHNICAL, SecondOpinionArgs, TechnicalCreated, basicFeatures } from "../../src/index.ts";

const requestId = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";

describe("Technische Session und Bestätigung der Isolation (EPIC-P117 T117.10, ADR-0155 §3)", () => {
  it("kennt die Arten einer technischen Session — `second_opinion` ist die erste", () => {
    expect(SESSION_TECHNICAL).toEqual(["second_opinion"]);
  });

  it("das Merkmal am `session.created` eines Zweitmeinungs-Ziels trägt Art und Auftrag — fehlt eines, ist es keins", () => {
    expect(TechnicalCreated.safeParse({ kind: "session.created", technical: "second_opinion", requestId }).success).toBe(true);
    for (const payload of [
      { kind: "session.created", technical: "second_opinion" },
      { kind: "session.created", requestId },
      { kind: "session.created", technical: "fuehrung", requestId },
      { kind: "session.started", technical: "second_opinion", requestId },
      { kind: "session.created", technical: "second_opinion", requestId: "keine-uuid" },
    ]) {
      expect(TechnicalCreated.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
    }
    // Zusatzfelder des Ereignisses stören nicht — alles hier wächst additiv.
    expect(TechnicalCreated.safeParse({ kind: "session.created", technical: "second_opinion", requestId, adapter: "claude", project: "/tmp" }).success).toBe(true);
  });

  it("`args.secondOpinion` ist streng: Auftrag und Quelle, nichts sonst", () => {
    const args = { requestId, sourceSessionId: "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f" };
    expect(SecondOpinionArgs.parse(args)).toEqual(args);
    for (const kaputt of [
      { requestId },
      { sourceSessionId: "s" },
      { ...args, sourceSessionId: "" },
      { ...args, requestId: "keine-uuid" },
      { ...args, workdir: "/quelle" },
      { ...args, permissionMode: "bypassPermissions" },
    ]) {
      expect(SecondOpinionArgs.safeParse(kaputt).success, JSON.stringify(kaputt)).toBe(false);
    }
  });

  it("die Bestätigung eines Adapters: bestätigt, oder mit Grund abgelehnt — nie still", () => {
    const ok = IsolatedReviewEvent.parse({ kind: "claude.isolated_review", requestId, confirmed: true });
    expect(ok).toEqual({ kind: "claude.isolated_review", requestId, confirmed: true });
    expect(IsolatedReviewEvent.parse({ kind: "dummy.isolated_review", requestId, confirmed: true, tools: 0, mcpServers: 0 })).toMatchObject({ confirmed: true, tools: 0, mcpServers: 0 });
    expect(IsolatedReviewEvent.parse({ kind: "claude.isolated_review", requestId, confirmed: false, reason: "tools_present", tools: 26 })).toMatchObject({ confirmed: false, reason: "tools_present" });
    for (const kaputt of [
      { kind: "claude.isolated_review", requestId, confirmed: false },
      { kind: "claude.isolated_review", requestId, confirmed: "ja" },
      { kind: "claude.isolated_review", requestId, confirmed: false, reason: "" },
      { kind: "claude.isolated_review", confirmed: true },
      { kind: "claude.result", requestId, confirmed: true },
      { kind: "session.isolated_review", requestId, confirmed: true },
      { kind: "claude.isolated_review", requestId, confirmed: true, tools: -1 },
    ]) {
      expect(IsolatedReviewEvent.safeParse(kaputt).success, JSON.stringify(kaputt)).toBe(false);
    }
  });

  it("`HarnessFeatures.isolatedReview` bleibt optional und boolean — fehlend heißt aus (ADR-0155 §3)", () => {
    expect(basicFeatures().isolatedReview).toBeUndefined();
    expect(basicFeatures({ isolatedReview: true }).isolatedReview).toBe(true);
  });
});
