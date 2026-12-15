import type { NormalizedEvent } from "@ancientvoid/contracts";

interface LoopGate {
  name: string;
  state: string;
  detail?: string;
}

interface LoopTask {
  id: string;
  text: string;
  status: "open" | "current" | "done";
}

/** BUG-0347: was der Loop gerade tut — die Stationen eines Laufs in der Reihenfolge, in der er sie passiert. */
type LoopLiveState = "starting" | "working" | "checking" | "review" | "ci" | "merge" | "gate" | "waiting" | "blocked" | "done";

/**
 * BUG-0347: der Zustand des Laufs aus seinen Lebenszeichen (Herzschlag, Zug-Ende, Gates, Halt).
 * `since` zählt die verstrichene Zeit, `beat` ist das letzte Zeichen — bleibt es aus, meldet die
 * Oberfläche das statt still „läuft“.
 */
interface LoopLive {
  state: LoopLiveState;
  /** Beginn dieses Zustands (ISO). */
  since: string;
  /** Letztes Lebenszeichen (ISO): Herzschlag oder Zustandswechsel. */
  beat: string;
  /** Ein Agenten-Zug läuft gerade (seit seinem Herzschlag, vor seinem Ende). */
  running: boolean;
  /** Nummer des laufenden oder zuletzt beendeten Zugs. */
  turn: number | null;
  /** Zug-Limit des Laufs, wenn der Loop es nennt. */
  maxTurns: number | null;
  /** Exit-Code des zuletzt beendeten Zugs; `null`, wenn der Zug ohne Ende brach. */
  exit: number | null;
  /** Nacharbeit, die der laufende oder nächste Zug erledigt. */
  repair: { attempt: number; of: number | null; gate: string } | null;
  /** Gate, das diesen Zustand ausgelöst hat (Name beim Connector). */
  gate: string | null;
  /** Der Grund in Worten des Loops (Gate-Detail, Halt, Reparatur). */
  reason: string | null;
  prUrl: string | null;
}

export interface LoopView {
  line: string | null;
  mode: string | null;
  activity: string | null;
  paused: boolean;
  progress: { done: number; total: number; phase: string | null; step: string | null; source: string | null } | null;
  /** Aus `loop.progress.tasks` — aufklappbare Liste im Panel (ohne Fabric). */
  tasks: LoopTask[];
  gate: LoopGate | null;
  /** Jedes Gate einmal, in der Reihenfolge seines ersten Berichts, mit dem letzten Stand — die Schrittleiste. */
  gates: LoopGate[];
  live: LoopLive | null;
  /** Zuletzt als erledigt gemeldete Aufgabe (`loop.task_done`). */
  lastDone: { task: string; text: string } | null;
  /** Der Loop wartet auf eine Person (securesight Exit 3). */
  hold: string | null;
  /** Aktive Störungen des Loops; leer = gesund. */
  broken: string[];
  stats: { completed: number; inProgress: number } | null;
  report: { text: string | null; blob: string | null; counts: Record<string, number> } | null;
  notices: { level: string; reason: string; at: string; fundstelle?: string }[];
  /** Projektmodus (securesight `project`): Intake-Zustand und Lauf, nur wie gemeldet. */
  intake: { status: string | null; ready: boolean; next: string | null } | null;
  lauf: { task: string | null; phase: string | null } | null;
  lastCommand: string | null;
  /** Freigaben des Orchestrators (Hermes `user_gates`): Name → erteilt. */
  orchestrator: { userGates: Record<string, boolean>; note: string | null } | null;
}

const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Ein Gate, das läuft: bei ralph-hub deckt `verify` die ganze Arbeit des Agenten, die anderen sind ihre Phase. */
const LIVE_OF_GATE: Record<string, LoopLiveState> = { verify: "working", review: "review", ci: "ci", merge: "merge" };

/**
 * EPIC-P19 T19.6: der Zustand eines Loops, ausschließlich aus seinen `loop.*`-Ereignissen gefaltet. Nichts wird
 * geschätzt: was der Loop nicht gemeldet hat, bleibt `null`. Spätere Ereignisse überschreiben frühere,
 * `loop.recovered` nimmt eine Störung oder den Halt zurück.
 *
 * BUG-0347: dazu der laufende Zustand (`live`) aus Herzschlag, Zug-Ende, Gates, Reparatur und Halt — die
 * Oberfläche zeigt daraus jederzeit, was der Loop tut.
 */
export function deriveLoopView(events: readonly NormalizedEvent[]): LoopView {
  const sessionState = new Map<string, string>();
  const progressOf = new Map<string, NonNullable<LoopView["progress"]>>();
  const v: LoopView = { line: null, mode: null, activity: null, paused: false, progress: null, tasks: [], gate: null, gates: [], live: null, lastDone: null, hold: null, broken: [], stats: null, report: null, notices: [], intake: null, lauf: null, lastCommand: null, orchestrator: null };
  /** Neuer Zustand; was der Loop nicht neu nennt, gilt vom vorigen weiter. */
  const live = (state: LoopLiveState, e: NormalizedEvent, extra: Partial<LoopLive> = {}): void => {
    const prev = v.live;
    v.live = {
      state,
      since: e.ts,
      beat: e.ts,
      running: false,
      turn: prev?.turn ?? null,
      maxTurns: prev?.maxTurns ?? null,
      exit: null,
      repair: prev?.repair ?? null,
      gate: null,
      reason: null,
      prUrl: prev?.prUrl ?? null,
      ...extra,
    };
  };
  for (const e of events) {
    if (e.type !== "system") continue;
    const p = e.payload as Record<string, unknown>;
    const kind = str(p.kind);
    // BUG-0348: Parken trifft die Session und damit den Loop — ralph-hub meldet es sonst erst mit dem nächsten Fortschritt.
    if (kind === "session.parked") v.paused = true;
    if (!kind?.startsWith("loop.")) continue;
    switch (kind) {
      case "loop.info":
        if (p.source === "intake") v.intake = { status: str(p.status), ready: p.ready === true, next: str(p.next) };
        if (p.source === "lauf-status") v.lauf = { task: str(p.task), phase: str(p.phase) };
        v.line = str(p.line) ?? v.line;
        v.mode = str(p.mode) ?? v.mode;
        v.activity = str(p.activity) ?? str(p.iterationStatus) ?? v.activity;
        if (str(p.activity)) v.paused = p.activity === "paused";
        if (!v.live) live("starting", e);
        break;
      case "loop.state": {
        const session = str(p.session);
        if (session && str(p.state)) sessionState.set(session, str(p.state)!);
        break;
      }
      case "loop.progress": {
        const done = num(p.done);
        const total = num(p.total);
        if (p.source === "hermes") {
          const raw = (p.userGates ?? {}) as Record<string, unknown>;
          v.orchestrator = { userGates: Object.fromEntries(Object.entries(raw).flatMap(([k, g]) => (typeof g === "boolean" ? [[k, g]] : []))), note: str(p.gateNote) };
        }
        if (done !== null && total !== null) {
          v.progress = { done, total, phase: str(p.phase), step: str(p.step), source: str(p.source) };
          const session = str(p.session);
          if (session) progressOf.set(session, v.progress);
        }
        if (Array.isArray(p.tasks)) {
          v.tasks = p.tasks.flatMap((raw) => {
            const t = raw as Record<string, unknown>;
            const id = str(t.id);
            const status = str(t.status);
            if (!id || (status !== "open" && status !== "current" && status !== "done")) return [];
            return [{ id, text: str(t.text) ?? id, status }];
          });
        }
        // BUG-0348: die Pause steht auch am nächsten Fortschritt — er kommt bei ralph-hub erst mit dem Zug-Ende.
        if (p.paused === true) v.paused = true;
        const g = p.gate as Record<string, unknown> | undefined;
        if (g && str(g.name) && str(g.state)) {
          const gate = { name: str(g.name)!, state: str(g.state)!, ...(str(g.detail) ? { detail: str(g.detail)! } : {}) };
          v.gate = gate;
          const known = v.gates.find((x) => x.name === gate.name);
          if (known) Object.assign(known, gate);
          else v.gates.push(gate);
          const detail = str(g.detail);
          const prUrl = str(p.prUrl);
          if (gate.state === "running") live(LIVE_OF_GATE[gate.name] ?? "gate", e, { gate: gate.name, reason: detail, prUrl });
          else if (gate.state === "green") live("checking", e, { gate: gate.name, reason: detail, prUrl });
          else if (gate.state === "red") live("blocked", e, { gate: gate.name, reason: detail, prUrl });
        } else if (str(p.status) === "wartend") live("waiting", e);
        else if (str(p.status) === "blocked") live("blocked", e);
        break;
      }
      case "loop.heartbeat": {
        // Der Schlag meldet den laufenden Zug; der erste eines Zugs beginnt die laufende Zeit.
        const turn = num(p.turn);
        const prev = v.live;
        const again = prev?.state === "working" && prev.turn === turn ? prev : null;
        v.live = {
          state: "working",
          since: again ? again.since : e.ts,
          beat: e.ts,
          running: true,
          turn,
          maxTurns: num(p.maxTurns) ?? prev?.maxTurns ?? null,
          exit: null,
          repair: prev?.repair ?? null,
          gate: prev?.gate ?? null,
          reason: prev?.reason ?? null,
          prUrl: prev?.prUrl ?? null,
        };
        break;
      }
      case "loop.turn":
        // Zug beendet: der Loop verarbeitet den Stand; danach folgt der nächste Schlag — oder ein Gate, ein Halt.
        live("checking", e, { turn: num(p.turn) ?? v.live?.turn ?? null, maxTurns: v.live?.maxTurns ?? null, repair: null, exit: typeof p.exit === "number" ? p.exit : null, prUrl: v.live?.prUrl ?? null });
        break;
      case "loop.repair":
        // Nacharbeit bestellt: der nächste Zug erledigt sie, der Schlag meldet ihn.
        live("working", e, { repair: { attempt: num(p.attempt) ?? 0, of: num(p.of) ?? null, gate: str(p.gate) ?? "" }, gate: str(p.gate), reason: str(p.reason), prUrl: v.live?.prUrl ?? null });
        break;
      case "loop.review":
        if (typeof p.ok !== "boolean") live("review", e);
        else if (!p.ok) live("blocked", e, { reason: v.live?.reason ?? null });
        break;
      case "loop.stats":
        v.stats = { completed: num(p.completed) ?? 0, inProgress: num(p.inProgress) ?? 0 };
        break;
      case "loop.report": {
        const counts = Object.fromEntries(Object.entries((p.counts ?? {}) as Record<string, unknown>).flatMap(([k, n]) => (num(n) !== null ? [[k, n as number]] : [])));
        v.report = { text: str(p.text), blob: str(p.blob), counts };
        break;
      }
      case "loop.hold":
        v.hold = str(p.reason) ?? "ohne Angabe";
        live("waiting", e, { gate: str(p.gate), reason: v.hold, prUrl: str(p.prUrl) });
        break;
      case "loop.broken": {
        const reason = str(p.reason) ?? "gestört";
        if (!v.broken.includes(reason)) v.broken.push(reason);
        break;
      }
      case "loop.recovered":
        if (p.what === "hold") {
          v.hold = null;
          live("starting", e);
        } else if (p.all === true) v.broken = [];
        else v.broken = v.broken.filter((r) => r !== str(p.reason));
        break;
      case "loop.notify": {
        v.notices = [...v.notices, { level: str(p.level) ?? "?", reason: str(p.reason) ?? "", at: str(p.at) ?? e.ts, ...(str(p.fundstelle) ? { fundstelle: str(p.fundstelle)! } : {}) }].slice(-5);
        const outcome = str(p.status);
        const prUrl = str(p.prUrl) ?? v.live?.prUrl ?? null;
        if (outcome === "merged" || outcome === "shadowed") live("done", e, { reason: str(p.reason), prUrl });
        else if (str(p.level) === "1") live("waiting", e, { reason: str(p.reason), prUrl });
        else if (str(p.level) === "2") live("blocked", e, { gate: str(p.gate), reason: str(p.reason), prUrl });
        break;
      }
      case "loop.task_done":
        v.lastDone = { task: str(p.task) ?? "", text: str(p.text) ?? "" };
        break;
      case "loop.command": {
        const c = str(p.command);
        v.lastCommand = c;
        if (c === "pause") v.paused = true;
        if (c === "resume") v.paused = false;
        if (typeof p.paused === "boolean") v.paused = p.paused;
        if (c === "setMode" || c === "set-mode" || str(p.mode)) v.mode = str(p.mode) ?? v.mode;
        // BUG-0348: Fortsetzen nimmt einen wartenden oder angehaltenen Lauf auf — ohne auf den nächsten Zug zu warten.
        if (c === "resume" && v.live && (v.live.state === "waiting" || v.live.state === "blocked")) live("starting", e, { turn: v.live.turn, maxTurns: v.live.maxTurns, prUrl: v.live.prUrl });
        break;
      }
    }
  }
  // Mehrere Sessions einer Linie: gezeigt wird die, an der gerade gearbeitet wird; sonst die zuletzt gemeldete.
  for (const [session, state] of sessionState) {
    const live = progressOf.get(session);
    if ((state === "working" || state === "waiting") && live) v.progress = live;
  }
  return v;
}

/** Eine Zeile für den Kopf der Session: „Loop · Name · Betriebsart“, mit Störung/Halt vorn. */
export function loopBadge(adapter: string, view: LoopView): { text: string; tone: "ok" | "warn" | "bad" } {
  const name = adapter.replace(/^loop:/, "");
  const base = `Loop · ${name}${view.mode ? ` · ${view.mode}` : ""}`;
  if (view.broken.length > 0) return { text: `${base} · gestört`, tone: "bad" };
  if (view.hold) return { text: `${base} · wartet auf dich`, tone: "warn" };
  if (view.paused) return { text: `${base} · pausiert`, tone: "warn" };
  return { text: base, tone: "ok" };
}

/**
 * BUG-0348/0349: die Pause gilt, sobald die Session geparkt ist — ralph-hub meldet sie sonst erst mit dem
 * Zug-Ende. Hat der Loop „Fortsetzen“ gemeldet, folgt der Hub-Status einen Poll später; die Oberfläche wartet nicht.
 */
export function loopPaused(view: LoopView, sessionStatus: string | undefined): boolean {
  return view.paused || (sessionStatus === "parked" && view.lastCommand !== "resume");
}

/** Die Zeichen der Zustandssprache (EPIC-P43 §4.1): Farbe, Form und Bewegung sagen dasselbe. */
export type LoopLiveMark = "working" | "approval" | "error" | "done" | "quiet";

type Words = { key: `loops.${string}`; params?: Record<string, string | number | undefined> };

export interface LoopLiveText {
  mark: LoopLiveMark;
  title: Words;
  detail: Words | null;
  /** Die Uhr läuft: der Loop ist in einer Phase unterwegs. */
  elapsed: boolean;
  /** In einem laufenden Zug fehlt das Lebenszeichen — länger als drei Schläge (je 30 s) keins. */
  stale: boolean;
}

const STALE_AFTER_MS = 90_000;

/**
 * BUG-0347: die Überschrift und der Grund zum laufenden Zustand — als Katalog-Schlüssel, damit die
 * Oberfläche nichts raten muss. Ein Loop ohne gemeldeten Zustand (andere Connector) bekommt seine
 * eigenen Wörter, ohne eine Tätigkeit zu behaupten.
 */
export function loopLiveText(view: LoopView, paused: boolean, now: number): LoopLiveText | null {
  const live = view.live;
  if (!live) return null;
  const words = (key: `loops.${string}`, params?: Record<string, string | number | undefined>): Words => (params ? { key, params } : { key });
  const reason = live.reason ? words("loops.live_reason", { reason: live.reason }) : null;
  if (paused && view.hold === null) {
    return { mark: "quiet", title: words("loops.live_paused"), detail: live.running ? words("loops.live_paused_running") : words("loops.live_paused_detail"), elapsed: false, stale: false };
  }
  const p = view.progress;
  const turn = live.turn ?? "?";
  const running = live.state === "working" && live.running;
  const base = { elapsed: running || live.state === "review" || live.state === "ci" || live.state === "merge" || live.state === "gate", stale: running && now - Date.parse(live.beat) > STALE_AFTER_MS };
  switch (live.state) {
    case "starting": {
      const own = view.activity ?? p?.phase ?? null;
      const step = p?.step ?? null;
      return { mark: own || step ? "quiet" : "working", title: own ? words("loops.live_own", { text: own }) : words("loops.live_starting"), detail: step ? words("loops.live_task_id", { id: step }) : own ? null : words("loops.live_starting_detail"), elapsed: false, stale: false };
    }
    case "working": {
      if (live.repair) {
        const repair = live.repair;
        return { mark: "working", title: running ? words(live.maxTurns !== null ? "loops.live_turn_limit" : "loops.live_turn", { n: turn, max: live.maxTurns ?? undefined }) : words("loops.live_repairing"), detail: words(repair.of !== null ? "loops.live_repair" : "loops.live_repair_open", { attempt: repair.attempt, of: repair.of ?? undefined, reason: live.reason ?? "" }), ...base };
      }
      const step = p?.step ?? null;
      const text = step ? (view.tasks.find((t) => t.id === step)?.text ?? step) : null;
      const title = running ? words(live.maxTurns !== null ? "loops.live_turn_limit" : "loops.live_turn", { n: turn, max: live.maxTurns ?? undefined }) : words("loops.live_working");
      const detail = step && text ? words(text !== step ? "loops.live_task" : "loops.live_task_id", { id: step, text }) : p?.total === 0 ? words("loops.live_plan") : view.lastDone ? words("loops.live_last_done", { task: view.lastDone.task }) : words("loops.live_next");
      return { mark: "working", title, detail, ...base };
    }
    case "checking": {
      const detail = live.exit === null ? words("loops.live_timeout") : live.exit !== 0 ? words("loops.live_exit", { code: live.exit }) : reason ?? words("loops.live_checking");
      return { mark: "working", title: words("loops.live_turn_done", { n: turn }), detail, elapsed: false, stale: false };
    }
    case "review":
      return { mark: "working", title: words("loops.live_review"), detail: reason ?? words("loops.live_review_detail"), ...base };
    case "ci":
      return { mark: "working", title: words("loops.live_ci"), detail: reason ?? words("loops.live_ci_detail"), ...base };
    case "merge":
      return { mark: "working", title: words("loops.live_merge"), detail: reason ?? words("loops.live_merge_detail"), ...base };
    case "gate":
      return { mark: "working", title: words("loops.live_gate", { name: live.gate ?? "?" }), detail: reason, ...base };
    case "waiting":
      return { mark: "approval", title: words("loops.live_waiting"), detail: reason ?? words("loops.live_waiting_detail"), elapsed: false, stale: false };
    case "blocked":
      return { mark: "error", title: words("loops.live_blocked"), detail: reason ?? words("loops.live_blocked_detail"), elapsed: false, stale: false };
    case "done":
      return { mark: "done", title: words("loops.live_done"), detail: reason, elapsed: false, stale: false };
  }
}
