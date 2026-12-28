import type { SessionEvent } from "./session-event.ts";

/** Schritte und Arbeit eines Zugs (aus turns.ts, T112.121): Typen, Werkzeug-Einordnung, Zusammenfassung. */
type StepState = "running" | "ok" | "error" | "open";

export interface Step {
  key: number;
  use: SessionEvent | null;
  result: SessionEvent | null;
  /** „Liest“, „Bearbeitet“, „Führt aus“ … oder der Werkzeugname, wenn er unbekannt ist. */
  verb: string;
  kind: StepKind;
  target: string;
  state: StepState;
  /** Erste Zeile des Ergebnisses bzw. des Fehlers, gekürzt. */
  short: string;
}

type StepKind = "read" | "edit" | "run" | "search" | "fetch" | "plan" | "delegate" | "other";

type WorkEntry = { kind: "step"; step: Step } | { kind: "note"; event: SessionEvent };

export interface Work {
  kind: "work";
  key: string;
  entries: WorkEntry[];
  /** Läuft noch: der Zug ist nicht beendet und die Session arbeitet. */
  running: boolean;
  startTs: string;
  endTs: string;
}

/** Die Schritte einer Arbeit. */
export function stepsOf(work: Work): Step[] {
  return work.entries.flatMap((entry) => (entry.kind === "step" ? [entry.step] : []));
}

const KIND_RULES: readonly [RegExp, StepKind, string][] = [
  [/^(bash|shell|exec|exec_command|run|run_command|command|terminal|local_shell)$/i, "run", "Führt aus"],
  [/^(read|view|cat|open|read_file|readfile|notebookread|view_image)$/i, "read", "Liest"],
  [/^(write|create|create_file|write_file)$/i, "edit", "Schreibt"],
  [/^(edit|multiedit|str_replace|str_replace_editor|apply_patch|patch|replace|notebookedit|update_file)$/i, "edit", "Bearbeitet"],
  [/^(grep|glob|search|find|list|ls|list_dir|codebase_search|file_search|rg)$/i, "search", "Sucht"],
  [/^(webfetch|fetch|web_fetch|websearch|web_search|http)$/i, "fetch", "Ruft ab"],
  [/^(todo[_-]?write|todo[_-]?update|update[_-]?todos?|update_plan|plan|task(create|update|list|get))$/i, "plan", "Plant"],
  [/^(task|agent|subagent|delegate|spawn_?agent|send_?input|send_?message|followup_?task|resume_?agent|close_?agent|interrupt_?agent|list_?agents)$/i, "delegate", "Beauftragt"],
];

// EPIC-P85 T85.4: geteilter Resolver — die Visualizer-Registry entscheidet über
// denselben Namen, den die Züge zeigen, nicht über eine zweite Namensschnur.
export function toolName(use: SessionEvent): string {
  const p = use.payload as { name?: unknown; tool?: unknown; command?: unknown };
  if (typeof p.name === "string" && p.name) return p.name;
  if (typeof p.tool === "string" && p.tool) return p.tool;
  if (typeof p.command === "string") return "exec";
  return "Werkzeug";
}

export function inputOf(use: SessionEvent): Record<string, unknown> {
  const raw = (use.payload as { input?: unknown }).input;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return { value: raw };
    }
  }
  return {};
}

const TARGET_KEYS = ["command", "cmd", "file_path", "filePath", "path", "files", "pattern", "query", "url", "description", "prompt"] as const;

function targetOf(use: SessionEvent, kind: StepKind): string {
  const input = inputOf(use);
  const direct = (use.payload as { command?: unknown }).command;
  if (kind === "run" && typeof direct === "string") return oneLine(direct);
  if (kind === "plan") {
    const todos = input.todos;
    if (Array.isArray(todos)) return `${todos.length} Punkte`;
  }
  for (const key of TARGET_KEYS) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) return oneLine(value);
    if (Array.isArray(value) && value.every((v) => typeof v === "string")) return oneLine(value.join(" "));
  }
  const first = Object.values(input).find((v) => typeof v === "string" && v.trim());
  return typeof first === "string" ? oneLine(first) : "";
}

function oneLine(text: string, max = 120): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function resultShort(result: SessionEvent): string {
  const p = result.payload as { error?: unknown; output?: unknown; content?: unknown; exitCode?: unknown };
  const text = [p.error, p.output, p.content].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const first = (text ?? result.summary ?? "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return first ? oneLine(first, 90) : "";
}

function isError(result: SessionEvent): boolean {
  const p = result.payload as { isError?: unknown; exitCode?: unknown };
  return p.isError === true || (typeof p.exitCode === "number" && p.exitCode !== 0);
}

export function describe(use: SessionEvent | null, result: SessionEvent | null): Step {
  const event = (use ?? result)!;
  const name = toolName(event);
  const localName = name.split(/\.|__|\//).at(-1) ?? name;
  // ACP liefert Kategorien auch dann, wenn der Titel eine freie Beschreibung ist.
  const category = typeof event.payload.kind === "string" ? event.payload.kind : "";
  const aliases: Record<string, string> = { execute: "exec", delete: "edit", move: "edit", think: "plan" };
  const rule = KIND_RULES.find(([re]) => re.test(localName)) ?? KIND_RULES.find(([re]) => re.test(aliases[category] ?? category));
  const kind = rule?.[1] ?? "other";
  const step: Step = {
    key: (use ?? result)!.seq,
    use,
    result: null,
    verb: rule?.[2] ?? name,
    kind,
    target: use ? targetOf(use, kind) : "",
    state: "running",
    short: "",
  };
  if (result) settle(step, result);
  return step;
}

export function settle(step: Step, result: SessionEvent): void {
  step.result = result;
  step.state = isError(result) ? "error" : "ok";
  step.short = resultShort(result);
}

const COUNT_WORDS: Partial<Record<StepKind, [string, string]>> = {
  read: ["gelesen", "gelesen"],
  edit: ["bearbeitet", "bearbeitet"],
  run: ["ausgeführt", "ausgeführt"],
  search: ["Suche", "Suchen"],
  fetch: ["Abruf", "Abrufe"],
};

/** Die gefaltete Zeile: „4 Schritte · 2 gelesen · 1 bearbeitet · 1 Fehler · 38 s“. */
export function workSummary(work: Work): string {
  const steps = stepsOf(work);
  const parts = [steps.length === 0 ? "Nachgedacht" : `${steps.length} ${steps.length === 1 ? "Schritt" : "Schritte"}`];
  const counts = new Map<StepKind, number>();
  for (const s of steps) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  for (const [kind, words] of Object.entries(COUNT_WORDS) as [StepKind, [string, string]][]) {
    const n = counts.get(kind) ?? 0;
    if (n > 0) parts.push(`${n} ${n === 1 ? words[0] : words[1]}`);
  }
  const errors = steps.filter((s) => s.state === "error").length;
  if (errors > 0) parts.push(`${errors} ${errors === 1 ? "Fehler" : "Fehler"}`);
  const ms = Date.parse(work.endTs) - Date.parse(work.startTs);
  if (Number.isFinite(ms) && ms >= 1000) parts.push(durationText(ms));
  return parts.join(" · ");
}

function durationText(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(s % 60).padStart(2, "0")} s`;
}

/** Der laufende Schritt (Schimmer): der letzte ohne Ergebnis, solange die Arbeit läuft. */
export function currentStep(work: Work): Step | null {
  if (!work.running) return null;
  const steps = stepsOf(work);
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i]!.state === "running") return steps[i]!;
  return null;
}

const QUESTION_TOOL = /^(ask_?user(_?question)?|request_?user_?input|question)$/i;

/** Eine Rückfrage an den Nutzer, die als Werkzeugaufruf kommt. */
export function isQuestionStep(step: Step): boolean {
  if (!step.use) return false;
  const name = toolName(step.use);
  return QUESTION_TOOL.test(name.split(/\.|__|\//).at(-1) ?? name);
}

/** Was gerade geschieht — „denkt“ und „antwortet“ ohne Text, sonst der laufende bzw. jüngste Schritt. */
export type Activity = { kind: "thinking" } | { kind: "answering" } | { kind: "step"; verb: string; target: string };

export function activityOf(work: Work, stream: "thinking" | "answering" | null): Activity {
  const running = currentStep(work);
  const last = running ?? stepsOf(work).at(-1);
  if (!running && stream) return { kind: stream };
  const lastEntry = work.entries.at(-1);
  if (!last || (!running && lastEntry?.kind === "note" && lastEntry.event.type === "thinking")) return { kind: "thinking" };
  return { kind: "step", verb: last.verb, target: last.target };
}
