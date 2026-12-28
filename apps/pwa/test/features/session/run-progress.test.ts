import { describe, expect, it, vi } from "vitest";
// EPIC-P61: Sprache auf Deutsch fixiert — Intl-Format und Katalogtexte der Tests sind de.
vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
import { estimateText, quotaSummary, runSummary } from "../../../src/features/session/presentation/run-progress-text.ts";
import { runProgress } from "../../../src/features/session/domain/run-progress.ts";
import { fmtDateTime } from "../../../src/shared/i18n/format.ts";
import { createPlanState, foldPlan, type SessionPlan } from "@ancientvoid/contracts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

const at = (s: number) => new Date(Date.UTC(2026, 8, 23, 12, 0, s)).toISOString();
const ev = (seq: number, sec: number, type: string, payload: Record<string, unknown>, summary = ""): NormalizedEvent => ({
  seq, ts: at(sec), sessionId: "s", type, summary, payload, blobRef: null,
});
const todos = (statuses: string[], tool = "todowrite") =>
  ({ id: "t", tool, input: { todos: statuses.map((status, i) => ({ content: `Aufgabe ${i}`, status })) } });

/** Die Liste, die die Session zeigt (ADR-0174): dieselbe Faltung wie im Hub. */
const planOf = (events: NormalizedEvent[]) => foldPlan(createPlanState("s"), events).plan?.tasks.map(({ title, status }) => ({ text: title, status }));

describe("runProgress", () => {
  it("P27: native resume starts a fresh elapsed clock and never reuses the interrupted plan", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt" }),
      ev(2, 10, "tool_use", todos(["completed", "pending"])),
      ev(3, 20, "system", { kind: "session.turn_end", reason: "interrupted" }),
      ev(4, 100, "system", { kind: "session.resumed" }),
    ];
    expect(runProgress(events, "interrupted", Date.parse(at(110)))).toBeNull();
    expect(runProgress(events, "working", Date.parse(at(110)))).toMatchObject({ elapsedMs: 10_000, source: "none", turnCount: 0 });
  });

  it("counts the agent's own plan and estimates the rest from measured velocity", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 10, "tool_use", todos(["pending", "pending", "pending", "pending"])),
      ev(3, 60, "tool_use", todos(["completed", "in_progress", "pending", "pending"])),
    ];
    const p = runProgress(events, "working", Date.parse(at(60)))!;
    expect(p).toMatchObject({ done: 1, total: 4, percent: 25, source: "todos", elapsedMs: 60_000 });
    // 1 item in the 10s→60s window → 3 remaining ≈ 150s (BUG-0062:
    // velocity between snapshots, not elapsed·(1-r)/r from turn start).
    expect(p.etaMs).toBe(150_000);
  });

  it("BUG-0062: a stale plan no longer inflates the ETA while time passes", () => {
    // Real-turn shape (2026-10-21): plan last advanced long ago, the agent
    // kept working without rewriting it. The display must not climb from
    // 25 min to ~2 h just because `now` moves.
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 210, "tool_use", todos(["completed", "pending", "pending", "pending", "pending", "pending", "pending", "pending"])),
      ev(3, 660, "tool_use", todos(["completed", "completed", "pending", "pending", "pending", "pending", "pending", "pending"])),
    ];
    const early = runProgress(events, "working", Date.parse(at(700)))!;
    const muchLater = runProgress(events, "working", Date.parse(at(1600)))!;
    // 1 item per 450s, 6 remaining → 2700s, and it stays exactly there.
    expect(early.etaMs).toBe(2_700_000);
    expect(muchLater.etaMs).toBe(2_700_000);
    expect(muchLater.elapsedMs).toBeGreaterThan(early.elapsedMs);
  });

  it("has no ETA before two progress snapshots — no guess (BUG-0062)", () => {
    // Plan first written with 1 item already done (common) — no velocity
    // measurable. The old formula answered elapsed·7 ≈ "noch ca. 7× so
    // lang wie bisher"; honesty beats that guess.
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 60, "tool_use", todos(["completed", "pending", "pending", "pending", "pending", "pending", "pending", "pending"])),
    ];
    const p = runProgress(events, "working", Date.parse(at(60)))!;
    expect(p.done).toBe(1);
    expect(p.total).toBe(8);
    expect(p.percent).toBe(13);
    expect(p.etaMs).toBeNull();
  });

  it("reads Claude's TodoWrite and leaves cancelled items out", () => {
    const events = [ev(1, 0, "user", { kind: "session.prompt", text: "x" }), ev(2, 30, "tool_use", { id: "c", name: "TodoWrite", input: { todos: [{ status: "completed" }, { status: "cancelled" }, { status: "pending" }] } })];
    expect(runProgress(events, "working", Date.parse(at(30)))).toMatchObject({ done: 1, total: 2, percent: 50 });
  });

  it("has no percent without a plan, and nothing when not working", () => {
    const events = [ev(1, 0, "user", { kind: "session.prompt", text: "x" }), ev(2, 5, "assistant", { text: "hi" })];
    expect(runProgress(events, "working", Date.parse(at(90)))).toMatchObject({ source: "none", percent: null, etaMs: null, elapsedMs: 90_000 });
    expect(runProgress(events, "idle", Date.parse(at(90)))).toBeNull();
  });

  it("BUG-0238: keeps reported todos visible while awaiting a question answer", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt" }),
      ev(2, 5, "tool_use", todos(["completed", "in_progress"])),
      ev(3, 10, "gate", { kind: "tool.permission_requested", question: true }),
    ];
    expect(runProgress(events, "waiting_approval", Date.parse(at(30)))).toMatchObject({
      percent: 50,
      etaMs: null,
    });
    expect(planOf(events)).toEqual([{ text: "Aufgabe 0", status: "completed" }, { text: "Aufgabe 1", status: "in_progress" }]);
  });

  it("T119.8: liest den omp-Plan aus details.phases des todo-Ergebnisses", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 5, "tool_use", { id: "t1", name: "todo", input: { op: "init", items: ["A", "B"] } }),
      ev(3, 6, "tool_result", {
        toolUseId: "t1",
        name: "todo",
        content: "Remaining items (2):\n  - A [in_progress] (Todos)\nOverall: 0/2 done, 2 open.",
        details: { op: "init", phases: [{ name: "Todos", tasks: [{ content: "A", status: "in_progress" }, { content: "B", status: "pending" }] }] },
      }),
      ev(4, 20, "tool_use", { id: "t2", name: "todo", input: { op: "done", task: "A" } }),
      ev(5, 21, "tool_result", {
        toolUseId: "t2",
        name: "todo",
        content: "Overall: 1/2 done, 1 open.",
        details: { op: "done", phases: [{ name: "Todos", tasks: [{ content: "A", status: "completed" }, { content: "B", status: "in_progress" }] }] },
      }),
    ];
    expect(runProgress(events, "working", Date.parse(at(21)))).toMatchObject({
      source: "todos",
      done: 1,
      total: 2,
      percent: 50,
    });
    expect(planOf(events)).toEqual([{ text: "A", status: "completed" }, { text: "B", status: "in_progress" }]);
  });

  it("T119.8: liest die pi-Form details.todos mit text/done", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 4, "tool_use", { id: "p1", name: "todo", input: { action: "add", text: "Lesen" } }),
      ev(3, 5, "tool_result", {
        toolUseId: "p1",
        content: "Added todo #1: Lesen",
        details: { action: "add", todos: [{ id: 1, text: "Lesen", done: false }, { id: 2, text: "Schreiben", done: true }] },
      }),
    ];
    expect(runProgress(events, "working", Date.parse(at(5)))).toMatchObject({
      done: 1,
      total: 2,
    });
    expect(planOf(events)).toEqual([{ text: "Lesen", status: "pending" }, { text: "Schreiben", status: "completed" }]);
  });

  it("T119.8: die gelesene omp-Liste im Ergebnistext reicht ohne details", () => {
    const content = [
      "Remaining items (1):",
      "  - B [pending] (Todos)",
      "Overall: 1/2 done, 1 open.",
      "  Todos:",
      "    - [X] A",
      "    - [ ] B (in progress)",
    ].join("\n");
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 4, "tool_use", { id: "t1", name: "todo", input: { op: "done", task: "A" } }),
      ev(3, 5, "tool_result", { toolUseId: "t1", name: "todo", content }),
    ];
    expect(runProgress(events, "working", Date.parse(at(5)))).toMatchObject({
      done: 1,
      total: 2,
    });
    expect(planOf(events)).toEqual([{ text: "A", status: "completed" }, { text: "B", status: "in_progress" }]);
  });

  it("T119.8: ein abgeschnittenes oder unlesbares Ergebnis lässt den vorigen Stand stehen", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "los" }),
      ev(2, 5, "tool_use", { id: "t1", name: "todo", input: { op: "init", items: ["A", "B"] } }),
      ev(3, 6, "tool_result", {
        toolUseId: "t1",
        details: { phases: [{ name: "Todos", tasks: [{ content: "A", status: "completed" }, { content: "B", status: "pending" }] }] },
      }),
      ev(4, 10, "tool_use", { id: "t2", name: "todo", input: { op: "done", task: "B" } }),
      ev(5, 11, "tool_result", { toolUseId: "t2", truncated: true, preview: "{\"phases\":[{\"tasks\":[{\"content\":\"A\"" }),
      ev(6, 12, "tool_result", { toolUseId: "t2", content: "Remaining items (1):\n  - B [pending] (Todos)\nOverall: 1/2 done, 1 open." }),
    ];
    expect(runProgress(events, "working", Date.parse(at(12)))).toMatchObject({
      done: 1,
      total: 2,
    });
    expect(planOf(events)).toEqual([{ text: "A", status: "completed" }, { text: "B", status: "pending" }]);
  });

  it("ADR-0174: Claude-Aufgaben zählen im Zug; die Änderung eines Plans aus dem vorigen Zug auch", () => {
    const task = (seq: number, sec: number, name: string, input: Record<string, unknown>, content: string) => [
      ev(seq, sec, "tool_use", { id: `c${seq}`, name, input }), ev(seq + 1, sec, "tool_result", { toolUseId: `c${seq}`, isError: false, content }),
    ];
    const events = [
      ev(1, 0, "user", { kind: "session.prompt" }),
      ...task(2, 1, "TaskCreate", { subject: "Lesen" }, "Task #1 created successfully: Lesen"),
      ...task(4, 2, "TaskCreate", { subject: "Bauen" }, "Task #2 created successfully: Bauen"),
      ev(6, 5, "user", { kind: "session.prompt" }),
    ];
    expect(runProgress(events, "working", Date.parse(at(6)))).toMatchObject({ source: "none", percent: null });
    expect(runProgress([...events, ...task(7, 9, "TaskUpdate", { taskId: "1", status: "completed" }, "Updated task #1 status")], "working", Date.parse(at(9)))).toMatchObject({ source: "todos", done: 1, total: 2, percent: 50 });
  });

  it("only counts the plan of the current turn", () => {
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "a" }),
      ev(2, 5, "tool_use", todos(["completed", "completed"])),
      ev(3, 20, "user", { kind: "session.prompt", text: "b" }),
    ];
    expect(runProgress(events, "working", Date.parse(at(30)))).toMatchObject({ source: "none", elapsedMs: 10_000 });
  });

  it("without a plan, estimates a typical turn from finished turns across the session", () => {
    // Two finished turns (30 s, 90 s) plus the running third one — the
    // strip can honestly say "Zug hier meist 1 min" instead of nothing.
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "a" }),
      ev(2, 30, "system", { kind: "session.turn_end" }),
      ev(3, 100, "user", { kind: "session.prompt", text: "b" }),
      ev(4, 190, "system", { kind: "session.turn_end" }),
      ev(5, 200, "user", { kind: "session.prompt", text: "c" }),
      ev(6, 205, "assistant", { text: "arbeitet…" }),
    ];
    expect(runProgress(events, "working", Date.parse(at(260)))).toMatchObject({
      source: "none",
      medianTurnMs: 60_000,
      turnCount: 2,
      elapsedMs: 60_000,
    });
  });

  it("keeps the turn estimate null with fewer than two finished turns", () => {
    // One duration is no statistics — same honesty rule as the plan ETA.
    const events = [
      ev(1, 0, "user", { kind: "session.prompt", text: "a" }),
      ev(2, 45, "system", { kind: "session.turn_end" }),
      ev(3, 60, "user", { kind: "session.prompt", text: "b" }),
    ];
    expect(runProgress(events, "working", Date.parse(at(80)))).toMatchObject({
      source: "none",
      medianTurnMs: null,
      turnCount: 1,
    });
  });
});

describe("quotaSummary", () => {
  it("names what is left per window, tightest first", () => {
    const usage = {
      supported: true,
      quota: { windows: [{ id: "seven_day", utilization: 0.2, resetsAt: "2026-09-28T00:00:00Z" }, { id: "five_hour", utilization: 0.62, resetsAt: "2026-09-23T14:00:00Z" }] },
    };
    const s = quotaSummary(usage, []);
    expect(s.level).toBe("ok");
    expect(s.text).toMatch(/^5h: 38 % frei · reset \d\d:\d\d · 7d: 80 % frei/);
    // Kurzform ohne Reset-Zeit — die Zusammenfassungszeile hat nur eine Zeile Platz.
    expect(s.short).toBe("5h: 38 % frei · 7d: 80 % frei");
  });

  it("warns when a window is nearly used up", () => {
    const usage = { supported: true, quota: { windows: [{ id: "five_hour", utilization: 0.93, resetsAt: "2026-09-23T14:00:00Z" }] } };
    expect(quotaSummary(usage, []).level).toBe("warn");
  });

  it("falls back to the provider's own limit error and labels a time without a zone", () => {
    const events = [ev(1, 0, "system", { kind: "provider.error", category: "quota", window: "5 h", resetAt: "2026-09-23 15:00:00" })];
    expect(quotaSummary({ supported: false, quota: null }, events)).toEqual({
      text: "5 h: erschöpft · frei ab 2026-09-23 15:00:00 (Zeitzone unbekannt)",
      short: "5 h: erschöpft",
      level: "err",
    });
  });

  it("Token-Abrechnung: ohne Kontingent stehen die Sitzungskosten kurz im selben Platz, mit Tooltip", () => {
    const s = quotaSummary({ supported: false, quota: null }, [], { usd: 0.0421, estimated: true });
    expect(s).toMatchObject({ text: "≈ 0,04 $", short: "≈ 0,04 $", level: "ok" });
    expect(s.hint).toBe("Kosten dieser Sitzung: ≈ 0,0421 $ (Token × Preisliste)");
    expect(quotaSummary(null, [], { usd: 0.003, estimated: false }).text).toBe("< 0,01 $");
    expect(quotaSummary(null, [], { usd: 12.5, estimated: false }).text).toBe("12,50 $");
  });

  it("Kontingent hat Vorrang vor Kosten; ohne beides schweigt die Anzeige", () => {
    const usage = { supported: true, quota: { windows: [{ id: "five_hour", utilization: 0.5, resetsAt: "2026-09-23T14:00:00Z" }] } };
    expect(quotaSummary(usage, [], { usd: 3, estimated: false }).short).toBe("5h: 50 % frei");
    expect(quotaSummary(null, [], { usd: 0, estimated: true }).level).toBe("none");
    expect(quotaSummary(null, [], null).level).toBe("none");
  });

  it("BUG-0375: rechnet z.ais englische Kontingentmeldung ohne Code 1308 in die Ortszeit", () => {
    const raw = 'Internal error: Usage limit reached for 5 hour. Your limit will reset at 2026-12-11 06:04:18: {"service":"session","errorName":"provider.quota","status":429}';
    const events = [ev(1, 0, "system", { kind: "provider.error", category: "quota", window: "5 h", resetAt: "2026-12-11 06:04:18", raw })];
    expect(quotaSummary({ supported: false, quota: null }, events).text).toBe(`5 h: erschöpft · frei ab ${fmtDateTime(Date.parse("2026-12-10T22:04:18Z"))}`);
  });

  it("says so when nothing is known", () => {
    expect(quotaSummary(null, [])).toEqual({ text: "Kontingent: Provider meldet nichts", short: "", level: "none" });
  });
});

describe("runSummary — die eine Handy-Zeile der Lauf-Leiste (Nutzerwunsch 30.11.2026)", () => {
  const est = { state: "ok" as const, n: 12, basis: "model" as const, medianMs: 300_000, p80Ms: 480_000, tokensPerSec: null };
  const none = { text: "", short: "", level: "none" as const };
  const base = { estimate: null, fill: null, windowTokens: null, quota: none };
  const texts = (chips: ReturnType<typeof runSummary>) => chips.map((c) => c.text);
  const running = (elapsedMs: number, over: Partial<ReturnType<typeof runProgress>> = {}) =>
    ({ source: "none", done: 0, total: 0, percent: null, elapsedMs, etaMs: null, medianTurnMs: null, turnCount: 0, ...over }) as ReturnType<typeof runProgress>;

  it("ohne Lauf und ohne Messung: nichts — kein erfundener Chip", () => {
    expect(runSummary({ progress: null, ...base })).toEqual([]);
    expect(runSummary({ progress: null, ...base, fallback: "70 Tokens erzeugt" })).toEqual([{ text: "70 Tokens erzeugt", level: null }]);
  });

  it("ohne Plan: Laufzeit, Restzeit aus der Hub-Schätzung, Kontext in Prozent", () => {
    expect(
      texts(runSummary({ progress: running(60_000), estimate: est, fill: 250_000, windowTokens: 1_000_000, quota: none })),
    ).toEqual(["seit 1 min", "≈ noch 4 min", "Kontext 25 %"]);
  });

  it("ohne Schätzung sagt die typische Zugdauer Orientierung, über P80 wird es laut", () => {
    expect(texts(runSummary({ progress: running(60_000), ...base }))).toEqual(["seit 1 min"]);
    const typical = running(60_000, { medianTurnMs: 1_080_000, turnCount: 4 });
    expect(texts(runSummary({ progress: typical, ...base }))).toEqual(["seit 1 min", "Zug meist 18 min"]);
    // BUG-0167: der Server-Median der eigenen Züge überlebt den Reload — er vor dem Client-Fenster.
    expect(
      texts(
        runSummary({
          ...base,
          progress: running(60_000),
          estimate: { ...est, state: "too-few", n: 2, medianMs: null, p80Ms: null, sessionMedianMs: 1_080_000, sessionTurns: 4 },
        }),
      ),
    ).toEqual(["seit 1 min", "Zug meist 18 min"]);
    const over = runSummary({ ...base, progress: running(600_000), estimate: est });
    expect(over).toEqual([{ text: "seit 10 min", level: null }, { text: "länger als üblich", level: "warn" }]);
    // Unter 5 Läufen steht die Schätzung nur in den Details, nicht in der Zeile.
    expect(texts(runSummary({ ...base, progress: running(60_000), estimate: { ...est, state: "too-few", n: 2, medianMs: null, p80Ms: null } }))).toEqual(["seit 1 min"]);
  });

  it("mit Plan: Zähler statt Laufzeit, Restzeit aus der Plan-Geschwindigkeit", () => {
    const plan = running(120_000, { source: "todos", done: 2, total: 4, percent: 50, etaMs: 180_000 });
    expect(texts(runSummary({ ...base, progress: plan, estimate: est }))).toEqual(["2/4", "≈ noch 3 min"]);
  });

  it("ADR-0174: der Plan der Session steht auch ohne laufenden Zug da, mit dem laufenden Schritt", () => {
    const task = (id: string, status: "completed" | "in_progress" | "pending") => ({ id, title: `Schritt ${id}`, status, order: 0, createdAt: 0, updatedAt: 0 });
    const plan: SessionPlan = { sessionId: "s", tasks: [task("1", "completed"), task("2", "in_progress"), task("3", "in_progress"), task("4", "pending")], createdAt: 0, updatedAt: 0, seq: 1 };
    expect(texts(runSummary({ ...base, progress: null, plan }))).toEqual(["☑ 1/4", "▶ Schritt 2"]);
    expect(texts(runSummary({ ...base, progress: running(60_000), plan }))).toEqual(["☑ 1/4", "seit 1 min", "▶ Schritt 2"]);
    expect(texts(runSummary({ ...base, progress: running(60_000, { source: "todos", done: 1, total: 4, percent: 25 }), plan }))).toEqual(["1/4", "▶ Schritt 2"]);
    expect(runSummary({ ...base, progress: null, plan: { ...plan, tasks: [] } })).toEqual([]);
  });

  it("Kontext färbt ab 50/70 %, ohne Fenster steht die Zahl; Kontingent nur, wenn es knapp wird", () => {
    expect(runSummary({ progress: null, ...base, fill: 600_000, windowTokens: 1_000_000 })).toEqual([{ text: "Kontext 60 %", level: "warn" }]);
    expect(runSummary({ progress: null, ...base, fill: 800_000, windowTokens: 1_000_000 })).toEqual([{ text: "Kontext 80 %", level: "err" }]);
    expect(texts(runSummary({ progress: null, ...base, fill: 250_000 }))).toEqual(["Kontext 250.000 Tokens"]);
    const okQuota = { text: "5h: 38 % frei · reset 14:00", short: "5h: 38 % frei", level: "ok" as const };
    expect(runSummary({ progress: null, ...base, quota: okQuota })).toEqual([]);
    const warnQuota = { ...okQuota, level: "warn" as const };
    expect(runSummary({ progress: null, ...base, quota: warnQuota })).toEqual([{ text: "5h: 38 % frei", level: "warn" }]);
    expect(runSummary({ progress: null, ...base, quota: { text: "5 h: erschöpft · frei ab 2026-09-23 15:00:00", short: "5 h: erschöpft", level: "err" } })).toEqual([
      { text: "5 h: erschöpft", level: "err" },
    ]);
  });

  // Nutzerwunsch 30.11.2026: die Zeile stand halb Englisch, halb Deutsch („running since … ·
  // ≈ noch 1 min · typisch 2 min … 8 Läufe, dieser Harness“) — die Sätze folgen der Sprache.
  it("auf Englisch spricht die ganze Leiste Englisch", () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "en" : null), setItem: () => {}, removeItem: () => {} });
    try {
      expect(estimateText(est, 60_000)).toBe("≈ 4 min left · typically 5 min, up to 8 min · 12 runs, this model");
      expect(estimateText({ ...est, state: "too-few", n: 2, medianMs: null, p80Ms: null }, 1000)).toBe("estimate after 5 runs (2 so far)");
      expect(texts(runSummary({ progress: running(60_000), estimate: est, fill: 250_000, windowTokens: 1_000_000, quota: none }))).toEqual([
        "running 1 min",
        "≈ 4 min left",
        "Context 25%",
      ]);
    } finally {
      vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
    }
  });
});

describe("estimateText (EPIC-P21 T21.3)", () => {
  const ok = { state: "ok" as const, n: 12, basis: "model" as const, medianMs: 300_000, p80Ms: 480_000, tokensPerSec: null };
  it("sagt ohne Daten nichts und nennt unter 5 Läufen den Grund statt einer Zahl", () => {
    expect(estimateText(null, 1000)).toBeNull();
    expect(estimateText({ ...ok, state: "no-data", n: 0, basis: "none", medianMs: null, p80Ms: null }, 1000)).toBeNull();
    expect(estimateText({ ...ok, state: "too-few", n: 2, medianMs: null, p80Ms: null }, 1000)).toBe("Schätzung ab 5 Läufen (bisher 2)");
  });
  it("Restzeit = Median − bisher, mit Streuung und Datenbasis", () => {
    expect(estimateText(ok, 60_000)).toBe("≈ noch 4 min · typisch 5 min, bis 8 min · 12 Läufe, dieses Modell");
    expect(estimateText({ ...ok, basis: "adapter" }, 60_000)).toContain("dieser Harness");
    expect(estimateText({ ...ok, basis: "session" }, 60_000)).toContain("12 Läufe, diese Session");
  });
  it("über dem P80 heißt es länger als üblich, nie eine negative Restzeit", () => {
    expect(estimateText(ok, 600_000)).toBe("länger als 80 % der Läufe (8 min) · 12 Läufe, dieses Modell");
    expect(estimateText(ok, 400_000)).toContain("≈ noch 0 min".replace("0 min", "< 1 min"));
  });
});
