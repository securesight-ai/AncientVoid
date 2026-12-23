import { describe, expect, it } from "vitest";

import { decide, schedule, scopeOf, stats, tokensByTurn, tokensOf } from "./mode-metrics.mjs";

const task = (id) => ({ id });
const EDITABLE = ["apps/pwa/src/features/inference/format.ts"];

describe("schedule — was `run` ansteuert (EPIC-P117 T117.17)", () => {
  it("ohne erfasste Läufe sind alle Zellen offen; die Reihenfolge der Zellen wechselt je Wiederholung", () => {
    const { jobs } = schedule({ records: [], tasks: [task("a"), task("b")], cells: ["x", "y", "z"], repetitions: 3 });
    expect(jobs).toHaveLength(18);
    expect(jobs.slice(0, 3).map((job) => job.cell)).toEqual(["x", "y", "z"]);
    expect(jobs.slice(6, 9).map((job) => job.cell)).toEqual(["y", "z", "x"]);
    expect(jobs[0].key).toBe("x/a/1");
  });

  it("beim Fortsetzen läuft nur, was kein Ergebnis hat; der Versuch setzt hinter den letzten", () => {
    const records = [{ key: "x/a/1", attempt: 2 }];
    const { jobs, nextAttempt } = schedule({ records, tasks: [task("a")], cells: ["x", "y"], repetitions: 1 });
    expect(jobs.map((job) => job.key)).toEqual(["y/a/1"]);
    expect(nextAttempt("x/a/1")).toBe(3);
    expect(nextAttempt("y/a/1")).toBe(1);
  });

  it("ohne Wiederholung bleibt nichts offen", () => {
    const records = ["x/a/1", "y/a/1"].map((key) => ({ key, attempt: 1 }));
    const { jobs } = schedule({ records, tasks: [task("a")], cells: ["x", "y"], repetitions: 1 });
    expect(jobs).toEqual([]);
  });
});

describe("scopeOf — Regelverstöße aus `git status --porcelain` (AC-P117-10)", () => {
  it("unterscheidet Dateien im zulässigen Umfang, eigene Tests und Dateien außerhalb des Umfangs", () => {
    const status = [
      "M  apps/pwa/src/features/inference/format.ts",
      "?? apps/pwa/test/extra.test.ts",
      " M packages/core/src/modules/x.ts",
      "R  old.ts -> neu.ts",
    ].join("\n");
    const out = scopeOf(status, EDITABLE);
    expect(out.changed).toEqual([
      "apps/pwa/src/features/inference/format.ts",
      "apps/pwa/test/extra.test.ts",
      "packages/core/src/modules/x.ts",
      "neu.ts",
    ]);
    expect(out.outside).toEqual(["apps/pwa/test/extra.test.ts", "packages/core/src/modules/x.ts", "neu.ts"]);
    expect(out.ownTests).toEqual(["apps/pwa/test/extra.test.ts"]);
  });

  it("ein unbeobachteter Ordner zählt als ein Pfad ohne Schlussstrich", () => {
    expect(scopeOf("?? notes/\n", EDITABLE).outside).toEqual(["notes"]);
  });

  it("ohne Änderung bleibt alles leer", () => {
    expect(scopeOf("", EDITABLE)).toEqual({ changed: [], outside: [], ownTests: [] });
  });

  it("ein Aufgabenobjekt statt der Liste der Pfade ist ein benannter Fehler, kein Absturz", () => {
    expect(() => scopeOf("", { id: "a", editable: EDITABLE })).toThrow("scopeOf needs the list of editable paths");
  });
});

describe("tokensOf — Tokens aus dem Journal, wie die Eval-Auswertung sie zählt", () => {
  it("zählt Eingabe, Cache und Ausgabe nativer Meldungen; geschätzte Meldungen zählen nicht und werden genannt", () => {
    const events = [
      { type: "system", payload: { kind: "opencode.step_finish", usage: { input: 1200, output: 80 }, cacheIncluded: true, cacheInputTokens: 1000 } },
      { type: "system", payload: { kind: "opencode.step_finish", usage: { input: 300, output: 40 } } },
      { type: "system", payload: { usage: { input: 999, output: 999 } }, tokensSource: "estimated" },
      { type: "assistant", payload: { text: "fertig" } },
    ];
    expect(tokensOf(events)).toEqual({ input: 1500, cache: 1000, output: 120, estimated: 1 });
  });

  it("ohne native Meldung bleibt alles null, nicht 0", () => {
    expect(tokensOf([{ type: "assistant", payload: { text: "fertig" } }])).toEqual({ input: null, cache: null, output: null, estimated: 0 });
  });

  it("teilt den Strom an jedem Zugende und zählt einen Rest ohne Zugende als letzten Zug", () => {
    const events = [
      { type: "system", payload: { usage: { input: 100, output: 10 } } },
      { type: "system", payload: { kind: "session.turn_end" } },
      { type: "system", payload: { usage: { input: 50, output: 5 } } },
      { type: "system", payload: { usage: { input: 25, output: 5 } } },
      { type: "system", payload: { kind: "session.turn_end" } },
      { type: "assistant", payload: { text: "fertig" } },
    ];
    expect(tokensByTurn(events).map((turn) => [turn.input, turn.output])).toEqual([[100, 10], [75, 10]]);
    expect(tokensByTurn([{ type: "assistant", payload: { text: "fertig" } }])).toEqual([]);
  });
});

describe("stats — Streuung neben jedem Mittelwert", () => {
  it("Median, Spanne und Zahl aus einer Stichprobe", () => {
    expect(stats([10, 1, 30, 2])).toEqual({ n: 4, median: 6, min: 1, max: 30 });
    expect(stats([5, 1, 9])).toEqual({ n: 3, median: 5, min: 1, max: 9 });
  });

  it("ohne Werte bleibt alles null und leere Felder zählen nicht", () => {
    expect(stats([])).toEqual({ n: 0, median: null, min: null, max: null });
    expect(stats([null, undefined, 4])).toEqual({ n: 1, median: 4, min: 4, max: 4 });
  });
});

describe("decide — Automatikregel aus AC-P117-10", () => {
  const baseline = { runs: 9, accepted: 6, violations: 1, tokensMedian: 100, wallMedian: 10 };

  it("gleiche Erfolgsquote, keine neuen Regelverstöße und weniger Tokens: Automatik ist zulässig", () => {
    expect(decide({ candidate: { ...baseline, tokensMedian: 70 }, baseline })).toEqual({ automation: true, reasons: [] });
  });

  it("niedrigere Erfolgsquote: Automatik bleibt aus, mit Grund", () => {
    const result = decide({ candidate: { ...baseline, accepted: 5, tokensMedian: 70 }, baseline });
    expect(result.automation).toBe(false);
    expect(result.reasons).toEqual(["Erfolgsquote niedriger als beim Einzelmodell"]);
  });

  it("ein neuer Regelverstoß reicht, dass sie bleibt aus", () => {
    const result = decide({ candidate: { ...baseline, violations: 2, tokensMedian: 70 }, baseline });
    expect(result.automation).toBe(false);
    expect(result.reasons).toEqual(["neue Regelverstöße gegenüber dem Einzelmodell"]);
  });

  it("mehr Tokens und mehr Dauer: bleibt aus", () => {
    const result = decide({ candidate: { ...baseline, tokensMedian: 120, wallMedian: 12 }, baseline });
    expect(result.automation).toBe(false);
    expect(result.reasons).toEqual(["weder Tokens noch Dauer im Median geringer"]);
  });

  it("weniger Dauer allein genügt; ohne vergleichbare Daten bleibt sie aus", () => {
    expect(decide({ candidate: { ...baseline, tokensMedian: 130, wallMedian: 6 }, baseline }).automation).toBe(true);
    const none = decide({ candidate: { runs: 0, accepted: 0, violations: 0, tokensMedian: null, wallMedian: null }, baseline });
    expect(none.automation).toBe(false);
    expect(none.reasons).toContain("ohne vergleichbare Daten bleibt sie aus");
  });
});
