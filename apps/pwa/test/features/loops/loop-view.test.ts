import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { deriveLoopView, loopBadge, loopLiveText, loopPaused } from "../../../src/features/loops/domain/loop-view.ts";

let seq = 0;
const ev = (payload: Record<string, unknown>): NormalizedEvent => ({ seq: ++seq, ts: "2026-10-28T10:00:00Z", sessionId: "s", type: "system", summary: "", payload, blobRef: null });

describe("deriveLoopView (T19.6)", () => {
  it("ohne Loop-Ereignisse bleibt alles leer — nichts wird erfunden", () => {
    const v = deriveLoopView([ev({ other: 1 }), { ...ev({ kind: "loop.info" }), type: "assistant" }]);
    expect(v).toMatchObject({ line: null, mode: null, progress: null, gate: null, hold: null, broken: [], report: null, paused: false });
  });

  it("faltet Info, Fortschritt, Gate und Befehle; Späteres überschreibt Früheres", () => {
    const v = deriveLoopView([
      ev({ kind: "loop.info", line: "alpha", mode: "supervised", activity: "working" }),
      ev({ kind: "loop.progress", done: 1, total: 4, phase: "Act", gate: { name: "ci", state: "running" } }),
      ev({ kind: "loop.progress", done: 2, total: 4, phase: "Review", gate: { name: "ci", state: "passed" } }),
      ev({ kind: "loop.command", command: "set-mode", mode: "dark" }),
      ev({ kind: "loop.command", command: "pause" }),
    ]);
    expect(v).toMatchObject({ line: "alpha", mode: "dark", paused: true, lastCommand: "pause" });
    expect(v.progress).toEqual({ done: 2, total: 4, phase: "Review", step: null, source: null });
    expect(v.gate).toEqual({ name: "ci", state: "passed" });
  });

  it("faltet die Aufgabenliste aus loop.progress.tasks (aufklappbares Panel)", () => {
    const v = deriveLoopView([
      ev({
        kind: "loop.progress",
        done: 1,
        total: 2,
        tasks: [
          { id: "T96.0", text: "Intake", status: "done" },
          { id: "T96.1", text: "ADR", status: "current" },
          { id: "junk", text: "x", status: "maybe" },
        ],
      }),
    ]);
    expect(v.tasks).toEqual([
      { id: "T96.0", text: "Intake", status: "done" },
      { id: "T96.1", text: "ADR", status: "current" },
    ]);
  });

  it("Störungen und Halt bleiben bis loop.recovered, einzeln oder gesammelt", () => {
    const base = [ev({ kind: "loop.broken", reason: "A" }), ev({ kind: "loop.broken", reason: "B" }), ev({ kind: "loop.hold", reason: "Gates rot" })];
    expect(deriveLoopView(base)).toMatchObject({ broken: ["A", "B"], hold: "Gates rot" });
    expect(deriveLoopView([...base, ev({ kind: "loop.recovered", reason: "A" })]).broken).toEqual(["B"]);
    expect(deriveLoopView([...base, ev({ kind: "loop.recovered", all: true })]).broken).toEqual([]);
    expect(deriveLoopView([...base, ev({ kind: "loop.recovered", what: "hold" })]).hold).toBeNull();
  });

  it("bei mehreren Sessions einer Linie zählt die, an der gerade gearbeitet wird", () => {
    const v = deriveLoopView([
      ev({ kind: "loop.state", session: "neu", state: "working" }),
      ev({ kind: "loop.progress", session: "neu", done: 2, total: 5 }),
      ev({ kind: "loop.progress", session: "alt", done: 6, total: 6 }),
    ]);
    expect(v.progress).toMatchObject({ done: 2, total: 5 });
    expect(deriveLoopView([ev({ kind: "loop.progress", session: "alt", done: 6, total: 6 })]).progress).toMatchObject({ done: 6 });
  });

  it("Hermes: Freigaben des Orchestrators (nur Wahrheitswerte) und Hinweis", () => {
    const v = deriveLoopView([ev({ kind: "loop.progress", source: "hermes", done: 1, total: 2, userGates: { push: false, merge: true, junk: "x" }, gateNote: "kein Push" })]);
    expect(v.orchestrator).toEqual({ userGates: { push: false, merge: true }, note: "kein Push" });
  });

  it("Stats, Bericht (Text oder Blob), Eskalationen (die letzten fünf)", () => {
    const notices = Array.from({ length: 7 }, (_, i) => ev({ kind: "loop.notify", level: "2", reason: `r${i}`, at: "t" }));
    const v = deriveLoopView([ev({ kind: "loop.stats", completed: 3, inProgress: 1 }), ev({ kind: "loop.report", blob: "abc", counts: { merged: 2, kaputt: "x" } }), ...notices]);
    expect(v.stats).toEqual({ completed: 3, inProgress: 1 });
    expect(v.report).toEqual({ text: null, blob: "abc", counts: { merged: 2 } });
    expect(v.notices.map((n) => n.reason)).toEqual(["r2", "r3", "r4", "r5", "r6"]);
  });

  it("das Kopf-Abzeichen nennt Loop und Betriebsart; Störung vor Halt vor Pause", () => {
    const view = deriveLoopView([ev({ kind: "loop.info", mode: "dark", activity: "working" })]);
    expect(loopBadge("loop:aspark-factory", view)).toEqual({ text: "Loop · aspark-factory · dark", tone: "ok" });
    const paused = deriveLoopView([ev({ kind: "loop.info", mode: "dark" }), ev({ kind: "loop.command", command: "pause" })]);
    expect(loopBadge("loop:x", paused)).toMatchObject({ text: "Loop · x · dark · pausiert", tone: "warn" });
    const held = deriveLoopView([ev({ kind: "loop.hold", reason: "r" }), ev({ kind: "loop.command", command: "pause" })]);
    expect(loopBadge("loop:x", held).text).toContain("wartet auf dich");
    const bad = deriveLoopView([ev({ kind: "loop.hold", reason: "r" }), ev({ kind: "loop.broken", reason: "x" })]);
    expect(loopBadge("loop:x", bad)).toMatchObject({ text: "Loop · x · gestört", tone: "bad" });
  });
});

/** Ein Ereignis mit eigenem Zeitstempel — die laufende Uhr zählt daran. */
const at =
  (ts: string) =>
  (payload: Record<string, unknown>): NormalizedEvent =>
    ({ seq: ++seq, ts, sessionId: "s", type: "system", summary: "", payload, blobRef: null });

describe("was der Loop gerade tut (BUG-0347)", () => {
  const start = { kind: "loop.info", source: "ralph-hub", epic: "PRD", mode: "dark" };
  const work = { kind: "loop.progress", done: 0, total: 0, status: "running", gate: { name: "verify", state: "running", detail: "Branch ralph/PRD von origin/main" } };
  const beat = (turn: number, task?: string) => ({ kind: "loop.heartbeat", source: "ralph-hub", epic: "PRD", role: "work", turn, maxTurns: 40, ...(task ? { task } : {}) });

  it("erster Zug ohne Aufgaben: der Herzschlag meldet den laufenden Zug samt Limit — die Zeit läuft ab ihm", () => {
    const v = deriveLoopView([ev(start), ev(work), at("2026-12-03T16:38:00.000Z")(beat(1)), at("2026-12-03T16:38:30.000Z")(beat(1))]);
    expect(v.live).toMatchObject({ state: "working", running: true, turn: 1, maxTurns: 40, since: "2026-12-03T16:38:00.000Z", beat: "2026-12-03T16:38:30.000Z" });
    expect(v.gates).toEqual([{ name: "verify", state: "running", detail: "Branch ralph/PRD von origin/main" }]);
    expect(loopLiveText(v, false, Date.parse("2026-12-03T16:38:45.000Z"))).toMatchObject({
      mark: "working",
      title: { key: "loops.live_turn_limit", params: { n: 1, max: 40 } },
      detail: { key: "loops.live_plan" },
      elapsed: true,
      stale: false,
    });
  });

  it("mit Auftragsliste nennt der Grund die aktuelle Aufgabe mit ihrem Text", () => {
    const v = deriveLoopView([
      ev(start),
      ev({ kind: "loop.progress", done: 1, total: 2, status: "running", step: "H1.2", tasks: [{ id: "H1.1", text: "Briefing", status: "done" }, { id: "H1.2", text: "Story-Gerüst", status: "current" }] }),
      ev({ kind: "loop.task_done", task: "H1.1", text: "Briefing" }),
      ev(beat(2)),
    ]);
    expect(loopLiveText(v, false, 0)).toMatchObject({ title: { key: "loops.live_turn_limit", params: { n: 2, max: 40 } }, detail: { key: "loops.live_task", params: { id: "H1.2", text: "Story-Gerüst" } } });
  });

  it("Zug-Ende und Nacharbeit: was geschafft wurde, und was der nächste Zug geraderücken soll", () => {
    const ended = deriveLoopView([ev(start), ev(work), ev(beat(1)), ev({ kind: "loop.turn", epic: "PRD", turn: 1, exit: 0 })]);
    expect(ended.live).toMatchObject({ state: "checking", running: false, turn: 1, exit: 0 });
    expect(loopLiveText(ended, false, 0)).toMatchObject({ title: { key: "loops.live_turn_done", params: { n: 1 } }, detail: { key: "loops.live_checking" }, elapsed: false });
    const failed = deriveLoopView([ev(start), ev(work), ev(beat(1)), ev({ kind: "loop.turn", epic: "PRD", turn: 1 })]);
    expect(loopLiveText(failed, false, 0)?.detail).toEqual({ key: "loops.live_timeout" });
    const repair = deriveLoopView([
      ev(start),
      ev(work),
      ev(beat(1)),
      ev({ kind: "loop.turn", epic: "PRD", turn: 1, exit: 0 }),
      ev({ kind: "loop.progress", source: "ralph-hub", epic: "PRD", mode: "dark", gate: { name: "verify", state: "red", detail: "Ziel blocked: Richtungswahl steht aus" } }),
      ev({ kind: "loop.repair", source: "ralph-hub", epic: "PRD", mode: "dark", attempt: 1, of: 3, retry: "work", gate: "verify", reason: "Ziel blocked: Richtungswahl steht aus" }),
      ev(beat(2, "REPAIR-1")),
    ]);
    expect(repair.live).toMatchObject({ state: "working", running: true, turn: 2, repair: { attempt: 1, of: 3, gate: "verify" } });
    expect(loopLiveText(repair, false, 0)).toMatchObject({ title: { key: "loops.live_turn_limit", params: { n: 2, max: 40 } }, detail: { key: "loops.live_repair", params: { attempt: 1, of: 3, reason: "Ziel blocked: Richtungswahl steht aus" } } });
  });

  it("die Schritte eines Dark-Laufs merken sich ihren Stand; am Ende steht das Ergebnis", () => {
    const gate = (name: string, state: string, detail: string, extra: Record<string, unknown> = {}) => ({ kind: "loop.progress", source: "ralph-hub", epic: "PRD", mode: "dark", gate: { name, state, detail }, ...extra });
    const pr = "https://github.com/securesight-ai/AncientVoid-Homepage/pull/1";
    const done = deriveLoopView([
      ev(start),
      ev(work),
      ev(beat(1)),
      ev(gate("verify", "green", "1 Commit(s), 199 Zeilen")),
      ev(gate("review", "running", "Review gestartet")),
      ev(gate("review", "green", "jedes Kriterium ok")),
      ev(gate("ci", "running", "PR #1 angelegt", { prUrl: pr })),
      ev(gate("ci", "green", "Pflicht-Checks grün: verify", { prUrl: pr })),
      ev(gate("merge", "running", "Merge-Befehl für PR #1", { prUrl: pr })),
      ev(gate("merge", "green", "gemergt", { prUrl: pr })),
      ev({ kind: "loop.notify", source: "ralph-hub", epic: "PRD", mode: "dark", status: "merged", level: "1", reason: "Dark-Lauf gemergt" }),
    ]);
    expect(done.gates.map((g) => [g.name, g.state])).toEqual([
      ["verify", "green"],
      ["review", "green"],
      ["ci", "green"],
      ["merge", "green"],
    ]);
    expect(done.live).toMatchObject({ state: "done", reason: "Dark-Lauf gemergt", prUrl: pr });
    expect(loopLiveText(done, false, 0)).toMatchObject({ mark: "done", title: { key: "loops.live_done" }, detail: { key: "loops.live_reason", params: { reason: "Dark-Lauf gemergt" } }, elapsed: false });
  });

  it("Review und CI laufen mit Uhr; ein rotes Gate mit Halt wartet auf dich", () => {
    const gate = (name: string, state: string, detail: string) => ev({ kind: "loop.progress", source: "ralph-hub", epic: "PRD", mode: "dark", gate: { name, state, detail } });
    const ci = deriveLoopView([ev(start), gate("verify", "green", "ok"), gate("review", "green", "ok"), gate("ci", "running", "PR #1 angelegt")]);
    expect(ci.live).toMatchObject({ state: "ci", gate: "ci", reason: "PR #1 angelegt" });
    expect(loopLiveText(ci, false, 0)).toMatchObject({ title: { key: "loops.live_ci" }, detail: { key: "loops.live_reason", params: { reason: "PR #1 angelegt" } }, elapsed: true });
    const held = deriveLoopView([
      ...[ev(start), gate("ci", "red", "CI rot: verify")],
      ev({ kind: "loop.notify", source: "ralph-hub", epic: "PRD", mode: "dark", status: "blocked", level: "2", gate: "ci", reason: "Dark-Lauf blockiert am Gate ci: CI rot: verify" }),
      ev({ kind: "loop.hold", source: "ralph-hub", epic: "PRD", mode: "dark", gate: "ci", reason: "Gate ci: CI rot: verify — „Weiter“ nimmt den Lauf wieder auf" }),
      ev({ kind: "loop.command", source: "ralph-hub", mode: "dark", command: "pause", paused: true }),
    ]);
    expect(held).toMatchObject({ hold: "Gate ci: CI rot: verify — „Weiter“ nimmt den Lauf wieder auf", paused: true });
    expect(held.live).toMatchObject({ state: "waiting", gate: "ci" });
    // Angehalten mit Halt ist kein „Pausiert“ — der Loop wartet auf dich.
    expect(loopLiveText(held, true, 0)).toMatchObject({ mark: "approval", title: { key: "loops.live_waiting" }, detail: { key: "loops.live_reason", params: { reason: held.hold } } });
    const limit = deriveLoopView([ev(start), ev(work), ev(beat(1)), ev({ kind: "loop.notify", source: "ralph-hub", epic: "PRD", level: "2", reason: "Turn-Limit erreicht (40) — Ziel nicht grün" })]);
    expect(loopLiveText(limit, false, 0)).toMatchObject({ mark: "error", title: { key: "loops.live_blocked" }, detail: { key: "loops.live_reason", params: { reason: "Turn-Limit erreicht (40) — Ziel nicht grün" } } });
  });

  it("bleibt das Lebenszeichen aus, sagt die Zeile das — still „läuft“ wäre gelogen", () => {
    const v = deriveLoopView([ev(start), ev(work), at("2026-12-03T16:38:00.000Z")(beat(1))]);
    expect(loopLiveText(v, false, Date.parse("2026-12-03T16:39:31.000Z"))).toMatchObject({ stale: true });
    expect(loopLiveText(v, false, Date.parse("2026-12-03T16:39:29.000Z"))).toMatchObject({ stale: false });
  });

  it("ein Loop ohne Zustandsmeldungen zeigt seine eigenen Wörter, ohne eine Tätigkeit zu behaupten", () => {
    const v = deriveLoopView([ev({ kind: "loop.info", loop: "fake-loop", line: "alpha", mode: "ruhig", status: "online" }), ev({ kind: "loop.progress", done: 1, total: 3, phase: "bauen", gate: { name: "policy", state: "passed" } })]);
    expect(v.live).toMatchObject({ state: "starting" });
    expect(loopLiveText(v, false, 0)).toMatchObject({ mark: "quiet", title: { key: "loops.live_own", params: { text: "bauen" } }, detail: null, elapsed: false });
    expect(v.gates).toEqual([{ name: "policy", state: "passed" }]);
  });
});

describe("Pause ist sofort zu sehen (BUG-0348)", () => {
  const start = { kind: "loop.info", source: "ralph-hub", epic: "PRD", mode: "dark" };
  const beat = { kind: "loop.heartbeat", source: "ralph-hub", epic: "PRD", role: "work", turn: 1, maxTurns: 40 };

  it("Parken der Session und der gemeldete Fortschritt setzen die Pause; das Abzeichen nennt sie", () => {
    const parked = deriveLoopView([ev(start), ev({ kind: "loop.progress", done: 0, total: 0, status: "running" }), ev({ kind: "session.parked", reason: "manual", actor: "pc" })]);
    expect(parked.paused).toBe(true);
    expect(loopBadge("loop:ralph-hub", parked)).toEqual({ text: "Loop · ralph-hub · dark · pausiert", tone: "warn" });
    expect(deriveLoopView([ev(start), ev({ kind: "loop.progress", done: 0, total: 43, status: "running", paused: true })]).paused).toBe(true);
  });

  it("während der Zug noch läuft, sagt die Pause das; der Connector meldet Pause und Fortsetzen sofort", () => {
    const running = deriveLoopView([ev(start), ev(beat), ev({ kind: "loop.command", source: "ralph-hub", epic: "PRD", command: "pause", paused: true })]);
    expect(running.paused).toBe(true);
    expect(loopLiveText(running, true, 0)).toMatchObject({ mark: "quiet", title: { key: "loops.live_paused" }, detail: { key: "loops.live_paused_running" }, elapsed: false });
    const ended = deriveLoopView([ev(start), ev(beat), ev({ kind: "loop.command", command: "pause", paused: true }), ev({ kind: "loop.turn", epic: "PRD", turn: 1, exit: 0 })]);
    expect(loopLiveText(ended, true, 0)).toMatchObject({ title: { key: "loops.live_paused" }, detail: { key: "loops.live_paused_detail" } });
    const resumed = deriveLoopView([ev(start), ev(beat), ev({ kind: "loop.command", command: "pause", paused: true }), ev({ kind: "loop.turn", turn: 1, exit: 0 }), ev({ kind: "loop.command", command: "resume", paused: false })]);
    expect(resumed.paused).toBe(false);
    expect(loopBadge("loop:ralph-hub", resumed)).toEqual({ text: "Loop · ralph-hub · dark", tone: "ok" });
  });

  it("der Hub-Status folgt dem Fortsetzen einen Poll später — die Oberfläche wartet nicht darauf (BUG-0349)", () => {
    const resumed = deriveLoopView([ev(start), ev(beat), ev({ kind: "loop.command", source: "ralph-hub", epic: "PRD", command: "resume", paused: false })]);
    expect(loopPaused(resumed, "parked")).toBe(false);
    const live = deriveLoopView([ev(start), ev(beat)]);
    expect(loopPaused(live, "parked")).toBe(true);
    expect(loopPaused(live, "working")).toBe(false);
  });
});
