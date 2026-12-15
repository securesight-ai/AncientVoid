import { describe, expect, it, vi } from "vitest";
// EPIC-P61: Sprache auf Deutsch fixiert — Intl-Format und Katalogtexte der Tests sind de.
vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
import { contextLevel, sessionContext, turnTokenStats } from "../../../src/features/session/domain/run-stats.ts";
import { tokenParts, compactTokens, turnStatsText } from "../../../src/features/session/presentation/run-stats-text.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

function ev(type: string, payload: Record<string, unknown>, extra: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return { seq: 1, ts: "2026-10-28T00:00:00Z", sessionId: "s", type, summary: "", payload, blobRef: null, ...extra };
}

describe("turnTokenStats — Kontextfüllung aus allen Adapter-Formaten", () => {
  it("liest usage.input (claude, cursor, acp, pi)", () => {
    const stats = turnTokenStats([ev("system", { usage: { input: 1200, output: 30 } })]);
    expect(stats.lastContextTokens).toBe(1200);
  });

  it("liest usage.inputTokens (camelCase)", () => {
    const stats = turnTokenStats([ev("system", { usage: { inputTokens: 15_500, outputTokens: 4 } })]);
    expect(stats.lastContextTokens).toBe(15_500);
  });

  it.each(["claude.result", "cursor.result", "codex.turn_complete", "acp.turn_end"])("BUG-0316: die Zugsumme aus %s ist keine Kontextfüllung", (kind) => {
    const summe = ev("system", { kind, usage: { input: 4_000_000, inputTokens: 4_000_000, output: 12 } });
    expect(turnTokenStats([summe]).lastContextTokens).toBeNull();
    expect(turnTokenStats([ev("system", { kind: "claude.context", contextInputTokens: 52_947 }), summe]).lastContextTokens).toBe(52_947);
  });

  it("BUG-0316: eine abgebrochene Antwort ohne Eingabe setzt die Füllung nicht auf 0", () => {
    const events = [ev("system", { kind: "pi.usage", usage: { input: 36_121, output: 203 } }), ev("system", { kind: "pi.usage", usage: { input: 0, output: 0 } })];
    expect(turnTokenStats(events).lastContextTokens).toBe(36_121);
  });

  it.each([
    { kind: "claude.compaction_end", trigger: "auto" },
    { kind: "pi.compaction_end", reason: "threshold", aborted: false },
    { kind: "pi.auto_compaction_end" },
    { kind: "codex.compaction_end" },
    { kind: "acp.compaction_end" },
  ])("BUG-0316: nach gelungener Verdichtung ($kind) zählt erst die neue Messung", (ende) => {
    const events = [ev("system", { kind: "claude.context", contextInputTokens: 366_776 }), ev("system", ende)];
    expect(sessionContext(events, null).fill).toBeNull();
    events.push(ev("system", { kind: "claude.context", contextInputTokens: 52_947 }));
    expect(sessionContext(events, null).fill).toBe(52_947);
  });

  it.each([
    { kind: "claude.compaction_end", success: false },
    { kind: "pi.compaction_end", aborted: true },
    { kind: "pi.compaction_end", aborted: false, errorMessage: "generation hit the token cap" },
    { kind: "pi.auto_compaction_end", success: false, finalError: "overloaded" },
    { kind: "acp.compaction_end", success: false },
  ])("BUG-0316: eine gescheiterte Verdichtung ($kind) lässt die Messung stehen", (ende) => {
    expect(sessionContext([ev("system", { kind: "claude.context", contextInputTokens: 170 }), ev("system", ende)], null).fill).toBe(170);
  });

  it("die letzte Meldung gewinnt, auch über mehrere Turns", () => {
    const stats = turnTokenStats([
      ev("system", { usage: { input: 100 } }),
      ev("system", { kind: "session.turn_end", code: 0 }, { seq: 2 }),
      ev("system", { usage: { input: 900 } }),
      ev("system", { kind: "session.turn_end", code: 0 }, { seq: 3 }),
    ]);
    expect(stats.lastContextTokens).toBe(900);
    expect(stats.turns.map((t) => t.contextTokens)).toEqual([100, 900]);
  });

  it("läuft der erste Zug noch, steht die Füllung trotzdem da (nicht erst ab turn_end)", () => {
    const stats = turnTokenStats([ev("system", { usage: { input: 700 } })]);
    expect(stats.lastContextTokens).toBe(700);
    expect(stats.turns).toHaveLength(0);
  });

  it("ohne jede Usage-Meldung bleibt es ehrlich unbekannt", () => {
    expect(turnTokenStats([ev("assistant", { text: "hallo" })]).lastContextTokens).toBeNull();
  });
});

const windowOf = (events: readonly NormalizedEvent[]) => sessionContext(events, null).metadata?.windowTokens ?? null;
const modelOf = (events: readonly NormalizedEvent[]) => sessionContext(events, null).metadata?.model ?? null;

describe("sessionContext — Modell-Ansagen", () => {
  it("BUG-0240: uses the native Codex window and keeps Claude's per-call context over its cumulative turn usage", () => {
    expect(windowOf([ev("system", { kind: "codex.token_usage", contextWindowTokens: 258_400 })])).toBe(258_400);
    const events = [
      ev("system", { kind: "claude.context", contextInputTokens: 27_356 }),
      ev("system", { kind: "claude.result", model: "claude-sonnet-5", contextWindowTokens: 1_000_000, usage: { input: 4, output: 82 } }),
    ];
    expect(windowOf(events)).toBe(1_000_000);
    expect(turnTokenStats(events).lastContextTokens).toBe(27_356);
  });

  it("BUG-0242: keeps ACP's context report over the turn's usage totals", () => {
    const events = [
      ev("system", { kind: "acp.model", model: "local", contextWindowTokens: 100 }),
      ev("system", { kind: "acp.context", contextInputTokens: 90, contextWindowTokens: 200 }),
      ev("system", { kind: "acp.turn_end", usage: { input: 120, output: 20 } }),
    ];
    expect(windowOf(events)).toBe(200);
    expect(turnTokenStats(events).lastContextTokens).toBe(90);
    expect(modelOf(events)).toBe("local");
  });
  it("behält das Fenster außerhalb des Tails und übernimmt frische Messungen nach dem Snapshot", () => {
    const totals = {
      generated: null, processed: null, contextFill: 400_000, cacheRead: null, usageEvents: 0, estimated: false,
      contextMetadata: { model: "zai/glm-5.4", windowTokens: 1_000_000, maxOutputTokens: null }, lastSeq: 600,
    };
    const tail = [ev("system", { usage: { input: 350_000 } }, { seq: 599 })];
    expect(sessionContext(tail, totals)).toEqual({ fill: 400_000, metadata: totals.contextMetadata });
    const compact = ev("system", { kind: "pi.context", contextInputTokens: null, contextWindowTokens: 1_000_000 }, { seq: 601 });
    expect(sessionContext([...tail, compact], totals)).toEqual({ fill: null, metadata: totals.contextMetadata });
    const usage = ev("system", { usage: { input: 62_000 } }, { seq: 602 });
    expect(sessionContext([...tail, compact, usage], totals)).toEqual({ fill: 62_000, metadata: totals.contextMetadata });
  });

  it("cursor.model trägt eine Fenstergröße wie acp/pi/opencode", () => {
    const events = [ev("system", { kind: "cursor.model", model: "auto", contextWindowTokens: 131_072 })];
    expect(windowOf(events)).toBe(131_072);
    expect(modelOf(events)).toBe("auto");
  });

  it("zeigt nach ACP-Compaction erst bei einer neuen nativen Messung wieder eine Füllung", () => {
    const events = [
      ev("system", { kind: "acp.context", contextInputTokens: 170, contextWindowTokens: 180 }),
      ev("system", { kind: "acp.compaction_end", tokensBefore: 170 }),
      ev("system", { kind: "acp.turn_end", usage: { input: 200 } }),
    ];
    expect(sessionContext(events, null).fill).toBeNull();
    expect(turnTokenStats(events).lastContextTokens).toBeNull();
    events.push(ev("system", { kind: "acp.context", contextInputTokens: 45, contextWindowTokens: 180 }));
    expect(sessionContext(events, null).fill).toBe(45);
  });

  it("die jüngste Ansage gewinnt; ohne Fenstergröße bleibt sie ehrlich null", () => {
    expect(
      windowOf([
        ev("system", { kind: "pi.model", model: "alt", contextWindowTokens: 100 }),
        ev("system", { kind: "acp.model", model: "neu" }, { seq: 2 }),
      ]),
    ).toBeNull();
    expect(modelOf([ev("system", { kind: "pi.model", model: "pi-1" })])).toBe("pi-1");
  });

  it("fremde Events und Modell-Announce ohne Name melden null", () => {
    expect(windowOf([ev("assistant", { text: "x" })])).toBeNull();
    expect(modelOf([ev("system", { kind: "acp.model" })])).toBeNull();
  });
});

describe("ehrliche Token-Beschriftung (BUG-0184, ADR-0084)", () => {
  it("nennt beide Zahlen beim Namen — und nie ein nacktes Σ", () => {
    const parts = tokenParts({ generated: 947_340, processed: 272_613_546, estimated: false });
    expect(parts).toEqual(["947.340 Tokens erzeugt", "272,6 Mio Tokens verarbeitet"]);
    expect(parts.join(" · ")).not.toContain("Σ");
  });

  it("eine ungemeldete Zahl fehlt, statt mit 0 gefüllt zu werden", () => {
    expect(tokenParts({ generated: null, processed: 42, estimated: true })).toEqual(["42 Tokens verarbeitet (Anteile geschätzt)"]);
    expect(tokenParts({ generated: null, processed: null, estimated: false })).toEqual([]);
  });

  it("die Beschriftung folgt der Sprache (ADR-0101) — keine deutschen Sätze im englischen Kopf", () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "en" : null), setItem: () => {}, removeItem: () => {} });
    try {
      expect(tokenParts({ generated: 947_340, processed: 272_613_546, estimated: true })).toEqual(["947,340 tokens generated", "272.6 M tokens processed (parts estimated)"]);
    } finally {
      vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
    }
  });

  it("Zug-Zeile unterscheidet erzeugt und verarbeitet", () => {
    const turns = turnTokenStats([
      ev("system", { usage: { input: 150_000, output: 40 } }, { tokensEst: 150_040 }),
      ev("system", { kind: "session.turn_end" }),
    ]).turns;
    expect(turnStatsText(1, turns)).toBe("Zug 1: 40 Tokens erzeugt · 150.040 verarbeitet · Kontext 150.000");
  });

  it("Zug-Zeile ohne gemeldete Ausgabe erfindet keine Ausgabe", () => {
    const turns = turnTokenStats([ev("system", {}, { tokensEst: 900 }), ev("system", { kind: "session.turn_end" })]).turns;
    expect(turnStatsText(2, turns)).toBe("Zug 2: 900 verarbeitet");
  });

  it("kurze Form bleibt unter einer Million exakt", () => {
    expect(compactTokens(999_999)).toBe("999.999");
    expect(compactTokens(1_500_000)).toBe("1,5 Mio");
    expect(compactTokens(272_613_546)).toBe("272,6 Mio");
  });

  it("Reasoning-Tokens zählen zum Erzeugten (codex-Form)", () => {
    const turns = turnTokenStats([
      ev("system", { usage: { inputTokens: 9_000, outputTokens: 300, reasoningOutputTokens: 120 } }, { tokensEst: 9_420 }),
      ev("system", { kind: "session.turn_end" }),
    ]).turns;
    expect(turnStatsText(1, turns)).toBe("Zug 1: 420 Tokens erzeugt · 9.420 verarbeitet · Kontext 9.000");
  });
});

describe("Kontextampel", () => {
  it.each([[40, "ok"], [49, "ok"], [50, "warn"], [69, "warn"], [70, "err"], [135, "err"]])(
    "zeigt bei %i Prozent %s", (fill, level) => expect(contextLevel(fill, 100)).toBe(level),
  );
  it("färbt keine unbekannte Kapazität", () => expect(contextLevel(40, null)).toBeNull());
});
