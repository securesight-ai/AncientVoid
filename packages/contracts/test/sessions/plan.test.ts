import { describe, expect, it } from "vitest";
import {
  createPlanState,
  foldPlan,
  MAX_EVENT_PAYLOAD_BYTES,
  planCounts,
  planPayloads,
  SESSION_CHECKPOINT,
  type NormalizedEvent,
  type PlanState,
} from "../../src/index.ts";

const T0 = 1_800_000_000_000;
let seq = 0;
const ev = (type: NormalizedEvent["type"], payload: Record<string, unknown>, at = ++seq): NormalizedEvent => ({
  seq: at, ts: new Date(T0 + at * 1000).toISOString(), sessionId: "s", type, summary: "", payload, blobRef: null,
});
const list = (rows: [string, string?][], tool = "todowrite", extra: Record<string, unknown> = {}) =>
  ev("tool_use", { id: `c${seq + 1}`, name: tool, input: { todos: rows.map(([content, status]) => ({ content, ...(status ? { status } : {}) })), ...extra } });
const start = (): PlanState => {
  seq = 0;
  return createPlanState("s");
};
const shown = (state: PlanState) => state.plan?.tasks.map((t) => `${t.id}:${t.title}:${t.status}`) ?? null;

/** Claude Code: ein Aufruf und sein Ergebnis, wie `task-tools.jsonl` sie zeigt. */
const create = (id: string, subject: string, call = `call-${id}`) => [
  ev("tool_use", { id: call, name: "TaskCreate", input: { subject, description: `${subject} genauer` } }),
  ev("tool_result", { toolUseId: call, isError: false, content: `Task #${id} created successfully: ${subject}` }),
];
const update = (id: string, input: Record<string, unknown>, content = `Updated task #${id} status`) => {
  const call = `up-${seq}`;
  return [ev("tool_use", { id: call, name: "TaskUpdate", input: { taskId: id, ...input } }), ev("tool_result", { toolUseId: call, isError: false, content })];
};

describe("Plan einer Session falten (ADR-0174)", () => {
  it("ohne Plan-Werkzeug gibt es keinen Plan und keine Prozentzahl", () => {
    const state = foldPlan(start(), [ev("user", { kind: "session.prompt" }), ev("tool_use", { id: "a", name: "Bash", input: { command: "ls" } }), ev("assistant", { text: "- [x] nur Text" })]);
    expect(state.plan).toBeNull();
    expect(planCounts([])).toEqual({ total: 0, done: 0, running: 0, open: 0, percent: null });
  });

  it("eine Liste wird angelegt, begonnen und erledigt; Nummer und Beginn der Aufgabe bleiben", () => {
    const first = foldPlan(start(), [list([["Lesen"], ["Bauen"]])]);
    expect(shown(first)).toEqual(["t1:Lesen:pending", "t2:Bauen:pending"]);
    const second = foldPlan(first, [list([["Lesen", "completed"], ["Bauen", "in_progress"]])]);
    expect(shown(second)).toEqual(["t1:Lesen:completed", "t2:Bauen:in_progress"]);
    expect(second.plan!.tasks[0]).toMatchObject({ createdAt: T0 + 1000, updatedAt: T0 + 2000, order: 0 });
    expect(second.plan).toMatchObject({ createdAt: T0 + 1000, updatedAt: T0 + 2000 });
    expect(planCounts(second.plan!.tasks)).toEqual({ total: 2, done: 1, running: 1, open: 0, percent: 50 });
  });

  it("dieselbe Liste noch einmal ändert nichts, dasselbe Ereignis noch einmal auch nicht", () => {
    const event = list([["Lesen", "in_progress"], ["Lesen"]]);
    const state = foldPlan(start(), [event]);
    expect(shown(state)).toEqual(["t1:Lesen:in_progress", "t2:Lesen:pending"]);
    expect(foldPlan(state, [event]).plan).toBe(state.plan);
    expect(foldPlan(state, [list([["Lesen", "in_progress"], ["Lesen"]])]).plan).toBe(state.plan);
  });

  it("Claude-Aufgaben: das Ergebnis vergibt die Nummer, Änderungen treffen genau eine Aufgabe", () => {
    let state = foldPlan(start(), [...create("1", "Lesen"), ...create("2", "Bauen"), ...update("1", { status: "in_progress" }), ...update("2", { status: "in_progress" })]);
    expect(shown(state)).toEqual(["1:Lesen:in_progress", "2:Bauen:in_progress"]);
    expect(state.plan!.tasks[0]!.description).toBe("Lesen genauer");
    state = foldPlan(state, [...update("1", { status: "completed" }), ...update("2", { subject: "Umbauen" }), ...create("3", "Prüfen"), ...update("2", { status: "deleted" }, "Updated task #2 deleted")]);
    expect(shown(state)).toEqual(["1:Lesen:completed", "3:Prüfen:pending"]);
    expect(state.plan!.tasks.map((t) => t.order)).toEqual([0, 1]);
    expect(state.calls).toEqual({});
  });

  it("eine abgelehnte oder unbestätigte Änderung zählt nicht", () => {
    const made = foldPlan(start(), create("1", "Lesen"));
    expect(foldPlan(made, update("1", { status: "completed" }, "Task not found")).plan).toBe(made.plan);
    expect(foldPlan(made, update("9", { status: "completed" })).plan).toBe(made.plan);
    expect(foldPlan(made, [ev("tool_use", { id: "x", name: "TaskUpdate", input: { taskId: "1", status: "completed" } })]).plan).toBe(made.plan);
    expect(foldPlan(made, [ev("tool_use", { id: "y", name: "TaskCreate", input: { subject: "Leer" } }), ev("tool_result", { toolUseId: "y", isError: true, content: "Hook blockiert" })]).plan).toBe(made.plan);
  });

  it("derselbe Aufruf noch einmal ändert nichts — auch keine Änderung, die inzwischen überholt ist", () => {
    const begin = [ev("tool_use", { id: "b", name: "TaskUpdate", input: { taskId: "1", status: "in_progress" } }), ev("tool_result", { toolUseId: "b", isError: false, content: "Updated task #1 status" })];
    const again = (events: NormalizedEvent[]) => events.map((e) => ({ ...e, seq: ++seq }));
    const made = foldPlan(start(), [...create("1", "Lesen"), ...create("2", "Bauen"), ...begin, ...update("1", { status: "completed" })]);
    expect(foldPlan(made, again([...create("1", "Lesen"), ...begin])).plan).toBe(made.plan);
  });

  it("nach /clear zählt Claude wieder ab 1: auch gleichnamige Aufgaben gehören zum neuen Plan (live 28.12.2026)", () => {
    const made = foldPlan(start(), [...create("1", "Lesen"), ...create("2", "Bauen")]);
    expect(shown(foldPlan(made, [...create("1", "Lesen", "neu-1"), ...create("2", "Doku", "neu-2")]))).toEqual(["1:Lesen:pending", "2:Doku:pending"]);
    const finished = foldPlan(made, [...update("1", { status: "completed" }), ...update("2", { status: "completed" })]);
    expect(shown(foldPlan(finished, [...create("1", "Lesen", "neu-3"), ...create("2", "Doku", "neu-4")]))).toEqual(["1:Lesen:pending", "2:Doku:pending"]);
  });

  it("vergibt der Harness die Nummern neu, beginnt ein neuer Plan", () => {
    const made = foldPlan(start(), [...create("1", "Lesen"), ...create("2", "Bauen")]);
    const restarted = foldPlan(made, create("1", "Andere Arbeit", "neu"));
    expect(shown(restarted)).toEqual(["1:Andere Arbeit:pending"]);
    expect(restarted.plan!.createdAt).toBeGreaterThan(made.plan!.createdAt);
  });

  it("unbekannter Status und halb lesbare Listen lassen den vorigen Stand stehen", () => {
    const made = foldPlan(start(), [list([["Lesen", "completed"]])]);
    expect(foldPlan(made, [list([["Lesen", "vielleicht"]])]).plan).toBe(made.plan);
    expect(foldPlan(made, [ev("tool_use", { id: "z", name: "todowrite", input: { todos: [{ content: "A" }, 7] } })]).plan).toBe(made.plan);
    expect(foldPlan(made, [{ ...ev("tool_use", { truncated: true, preview: '{"name":"todowrite"' }), blobRef: "sha256:x" }]).plan).toBe(made.plan);
  });

  it("nur ein ausdrücklich geleerter Plan ist leer, ein leeres Ergebnis nicht", () => {
    const made = foldPlan(start(), [list([["Lesen"]])]);
    const asked = foldPlan(made, [ev("tool_use", { id: "q", name: "todo", input: { action: "list" } }), ev("tool_result", { toolUseId: "q", content: "No todos", details: { todos: [] } })]);
    expect(asked.plan).toBe(made.plan);
    expect(shown(foldPlan(made, [list([])]))).toEqual([]);
  });

  it("der Titel gilt für seinen Plan: Fortschritt behält ihn, ein neuer Plan erbt ihn nicht", () => {
    const named = foldPlan(start(), [list([["Lesen"], ["Bauen"]], "todowrite", { title: "Umbau" })]);
    const going = foldPlan(named, [list([["Lesen", "completed"], ["Bauen"]])]);
    expect(going.plan!.title).toBe("Umbau");
    expect(foldPlan(going, [list([["Ganz anderes"]])]).plan).not.toHaveProperty("title");
  });

  it("die Liste eines Subagenten ersetzt den Plan der Session nicht", () => {
    const made = foldPlan(start(), [list([["Lesen"]], "TodoWrite")]);
    const sub = ev("tool_use", { id: "sub", name: "TodoWrite", parentToolUseId: "task-1", input: { todos: [{ content: "Teil", status: "pending" }] } });
    expect(foldPlan(made, [sub]).plan).toBe(made.plan);
  });

  it("ein Werkzeugname mit `functions.` davor ist dasselbe Werkzeug, ein unlesbarer Zeitstempel kein Grund, den Plan zu verlieren", () => {
    expect(shown(foldPlan(start(), [list([["Lesen"]], "functions.todowrite")]))).toEqual(["t1:Lesen:pending"]);
    const state = foldPlan(start(), [{ ...list([["Lesen"]]), ts: "kaputt" }]);
    expect(foldPlan(createPlanState("s"), planPayloads(state.plan!).map((p) => ev("system", JSON.parse(JSON.stringify(p))))).plan?.tasks).toHaveLength(1);
  });

  it("Cursor meldet mit `merge` nur die geänderten Aufgaben", () => {
    const cursor = (todos: unknown[], merge: boolean) => ev("tool_use", { id: `u${seq}`, name: "updateTodos", input: { todos, merge } });
    const state = foldPlan(start(), [
      cursor([{ id: "a", content: "Lesen", status: "TODO_STATUS_IN_PROGRESS" }, { id: "b", content: "Bauen", status: "TODO_STATUS_PENDING" }], false),
      cursor([{ id: "a", content: "Lesen", status: "TODO_STATUS_COMPLETED" }, { id: "c", content: "Prüfen", status: "TODO_STATUS_PENDING" }], true),
    ]);
    expect(shown(state)).toEqual(["a:Lesen:completed", "b:Bauen:pending", "c:Prüfen:pending"]);
  });

  it("Prozent: gestrichene Aufgaben zählen nicht, 100 gibt es nur für alles", () => {
    const of = (done: number, open: number, cancelled = 0) =>
      planCounts([...Array(done).fill({ status: "completed" }), ...Array(open).fill({ status: "pending" }), ...Array(cancelled).fill({ status: "cancelled" })] as { status: "completed" }[]);
    expect(of(1, 7).percent).toBe(13);
    expect(of(1, 1, 3)).toMatchObject({ total: 2, percent: 50 });
    expect(of(299, 1).percent).toBe(99);
    expect(of(3, 0).percent).toBe(100);
    expect(of(0, 0, 2).percent).toBeNull();
  });
});

describe("Plan im Journal (K5, K7)", () => {
  const big = () => foldPlan(start(), [list(Array.from({ length: 120 }, (_, i) => [`Aufgabe ${i}: ${"ü".repeat(150)}`, i < 40 ? "completed" : "pending"] as [string, string]))]);
  const record = (state: PlanState) => planPayloads(state.plan!).map((p) => ev("system", p));

  it("jede Nutzlast bleibt unter K5, und die Teile ergeben wieder denselben Plan", () => {
    const state = big();
    const events = record(state);
    expect(events.length).toBeGreaterThan(1);
    for (const e of events) expect(Buffer.byteLength(JSON.stringify(e.payload))).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
    const back = foldPlan(createPlanState("s"), events);
    expect(back.plan).toEqual({ ...state.plan, seq: events.at(-1)!.seq });
  });

  it("fehlt ein Teil, gilt der vorige Plan weiter", () => {
    const events = record(big());
    expect(foldPlan(createPlanState("s"), events.slice(1)).plan).toBeNull();
    expect(foldPlan(createPlanState("s"), events.filter((_, i) => i !== 1)).plan).toBeNull();
    expect(foldPlan(createPlanState("s"), events.slice(0, -1)).plan).toBeNull();
  });

  it("Snapshot plus Rest des Stroms ergibt das ganze Replay", () => {
    let state = start();
    const journal: NormalizedEvent[] = [];
    const push = (events: NormalizedEvent[]) => {
      const before = state.plan;
      state = foldPlan(state, events);
      journal.push(...events);
      if (state.plan && state.plan !== before) journal.push(...record(state));
    };
    push([list([["A"], ["B"]])]);
    push(update("t1", { status: "completed" }));
    const cut = journal.length;
    const snapshot = foldPlan(createPlanState("s"), journal);
    push([list([["A", "completed"], ["B", "in_progress"], ["C"]])]);
    const whole = foldPlan(createPlanState("s"), journal);
    expect(foldPlan(createPlanState("s", snapshot.plan), journal.slice(cut)).plan).toEqual(whole.plan);
    // Auch wer Überlappendes noch einmal liest (Reconnect, Resync), kommt auf denselben Stand.
    expect(foldPlan(createPlanState("s", snapshot.plan), journal).plan).toEqual(whole.plan);
    expect(shown(whole)).toEqual(["t1:A:completed", "t2:B:in_progress", "t3:C:pending"]);
  });

  it("der jüngste Checkpoint kommt mit zurück, ein unlesbarer nicht", () => {
    const good = ev("system", { kind: SESSION_CHECKPOINT, reason: "milestone", note: "Login fertig", tasks: { total: 2, done: 1, running: ["Bauen"], open: [] } });
    const state = foldPlan(start(), [{ ...good, seq: 5 }, ev("system", { kind: SESSION_CHECKPOINT, reason: "erfunden", tasks: null }, 6)]);
    expect(state.checkpoint).toMatchObject({ reason: "milestone", note: "Login fertig", seq: 5 });
  });
});
