import { describe, expect, it, vi } from "vitest";
import { isInfrastructureFailure } from "./protocol.mjs";
import { assertEngineAlive, journalOf } from "./rules-series.mjs";

const event = (seq, type, payload) => ({ seq, type, payload });

describe("journalOf — was das Journal über einen Lauf sagt (EPIC-P114 T114.6)", () => {
  it("kennt die Zustellung der Regeln, die letzte Abschlussmeldung, Tokens und Testläufe", () => {
    const journal = journalOf([
      event(1, "system", { kind: "session.created" }),
      event(2, "user", { kind: "session.prompt", text: "Auftrag" }),
      event(3, "system", { kind: "session.rules_delivered", version: 1, rules: true, reason: "start" }),
      event(4, "assistant", { text: "Ich schaue mich um." }),
      event(5, "tool_use", { name: "bash", input: { command: "npm test -- foo" } }),
      event(6, "tool_use", { name: "bash", input: { command: "npx vitest run packages/core" } }),
      event(7, "tool_use", { name: "bash", input: { command: "ls -la" } }),
      event(8, "tool_use", { name: "write", input: { path: "a.ts", content: "x" } }),
      event(9, "system", { kind: "pi.usage", usage: { input: 100, output: 10 }, cacheInputTokens: 90 }),
      event(10, "system", { kind: "pi.usage", usage: { input: 50, output: 5 } }),
      event(11, "assistant", { text: "Erledigt und geprüft." }),
    ]);
    expect(journal).toEqual({
      rulesDelivered: true,
      finalText: "Erledigt und geprüft.",
      tokens: { input: 150, output: 15, cacheRead: 90 },
      testRuns: 2,
      engineError: null,
    });
  });

  it("endet der Zug im Fehler und ein Motorfehler steht im Journal, ist das der Grund; ohne Motorfehler bleibt es ein Ergebnis", () => {
    const engine = (seq, raw) => event(seq, "system", { kind: "provider.error", provider: "pi", category: "unknown", title: "Fehler beim Provider", raw });
    const zugende = event(3, "system", { kind: "session.turn_end", code: null, reason: "error" });
    expect(journalOf([event(1, "assistant", { text: "Ich schaue " }), engine(2, "engine closed the connection"), zugende]).engineError).toBe("engine closed the connection");
    // pi wiederholt von selbst: Der letzte Fehler kommt ohne Text, gemeint ist der davor.
    expect(journalOf([engine(1, "Stream ended without finish_reason"), engine(2, ""), zugende]).engineError).toBe("Stream ended without finish_reason");
    expect(journalOf([event(1, "assistant", { text: "Fertig." }), event(2, "system", { kind: "session.turn_end", code: 0 })]).engineError).toBeNull();
    expect(journalOf([event(1, "system", { kind: "session.turn_end", code: 1, reason: "error", detail: "Hintergrundarbeit fehlgeschlagen" })]).engineError).toBeNull();
  });

  it("ohne Zustellung und ohne Abschlussmeldung bleibt beides offen erkennbar", () => {
    const journal = journalOf([
      event(1, "system", { kind: "session.created" }),
      event(2, "assistant", { text: 42 }),
      event(3, "tool_result", { content: "…session.rules_delivered…" }),
    ]);
    expect(journal).toEqual({ rulesDelivered: false, finalText: "", tokens: { input: 0, output: 0, cacheRead: 0 }, testRuns: 0, engineError: null });
  });
});

describe("assertEngineAlive — Zeitlimit an toter Engine ist Infrastruktur, kein Ergebnis (ADR-0128)", () => {
  it("ohne Engine-Adresse gibt es keine Sonde: das Zeitlimit bleibt ein Ergebnis", async () => {
    const probe = vi.fn();
    await assertEngineAlive({}, probe);
    expect(probe).not.toHaveBeenCalled();
  });

  it("eine tote Engine ist Infrastrukturausfall (Wiederholung), nie ein Aufgabenfehler", async () => {
    const probe = vi.fn().mockRejectedValue(new Error("The operation was aborted due to timeout"));
    const error = await assertEngineAlive({ engineHealthUrl: "http://127.0.0.1:8197/v1/models" }, probe).catch((reason) => reason);
    expect(isInfrastructureFailure(error)).toBe(true);
  });

  it("ein Motorfehler mitten im Lauf ist ebenfalls Infrastrukturausfall, nie ein Ergebnis des Arms", () => {
    expect(isInfrastructureFailure(new Error("engine failed during turn: engine closed the connection"))).toBe(true);
    expect(isInfrastructureFailure(new Error("T114.6 reference/a/1: judge failed"))).toBe(false);
  });
});
