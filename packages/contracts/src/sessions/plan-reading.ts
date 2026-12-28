import { z } from "zod";
import type { NormalizedEvent } from "./event.ts";

/**
 * ADR-0174: die eine Normalisierung aller Plan-Werkzeuge. Jede CLI schreibt ihren Plan anders:
 * ganze Listen (`TodoWrite`, `todowrite`, ACP- und Codex-Pläne), Ergebnisse op-basierter Werkzeuge
 * (`todo` in pi und omp, EPIC-P119 T119.8) oder einzelne Aufgaben mit Nummer (`TaskCreate`,
 * `TaskUpdate` in Claude Code). Unlesbares ergibt `null`: der vorige Stand bleibt, geraten wird nie.
 */

/** `cancelled`: OpenCode, pi und omp streichen Aufgaben; sie zählen nicht in den Fortschritt. */
export const SESSION_TASK_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export const SessionTaskStatus = z.enum(SESSION_TASK_STATUSES);
export type SessionTaskStatus = z.infer<typeof SessionTaskStatus>;

export interface TaskReading {
  /** Nummer des Harness, falls er eine vergibt. */
  id?: string;
  title: string;
  description?: string;
  status: SessionTaskStatus;
}

export type PlanReading =
  /** Der ganze Plan; `merge`: nur die genannten Aufgaben, der Rest bleibt. */
  | { kind: "list"; tasks: TaskReading[]; merge: boolean; title?: string }
  | { kind: "add"; task: TaskReading & { id: string } }
  | { kind: "change"; id: string; status?: SessionTaskStatus | "deleted"; title?: string; description?: string };

/** Ein Aufruf, dessen Ergebnis noch aussteht: erst das Ergebnis nennt die Nummer oder bestätigt die Änderung. */
export interface PlanCall {
  tool: string;
  input: Record<string, unknown>;
}

/** Was die Faltung von einem Ereignis braucht — die PWA führt `type` als freien Text. */
export type PlanSource = Pick<NormalizedEvent, "seq" | "ts" | "payload" | "blobRef"> & { type: string };

export const TASK_TITLE_MAX = 200;
export const TASK_DESCRIPTION_MAX = 400;
/** Der Text, den die Oberfläche seit EPIC-P20 für Einträge ohne Wortlaut zeigt. */
const UNTITLED = "(ohne Beschreibung)";

const LIST_TOOL = /^(todo|todo[_-]?write|todo[_-]?update|update[_-]?todos?)$/i;
const TASK_TOOL = /^task(create|update)$/i;
const LIST_LINE = /^\s*[-*+]\s*\[([^\]])\]\s*(.*)$/;

/** Führt dieses Werkzeug einen Plan? Danach richten sich auch Adapter, die Beigaben sonst kürzen (K5). */
export function isPlanTool(name: unknown): boolean {
  return typeof name === "string" && (LIST_TOOL.test(name) || TASK_TOOL.test(name));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const oneLine = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

export function planToolName(payload: Record<string, unknown>): string {
  const name = typeof payload.tool === "string" ? payload.tool : typeof payload.name === "string" ? payload.name : "";
  return name.replace(/^functions\./, "");
}

const STATUS: Record<string, SessionTaskStatus> = {
  pending: "pending",
  open: "pending",
  todo: "pending",
  not_started: "pending",
  in_progress: "in_progress",
  inprogress: "in_progress",
  active: "in_progress",
  completed: "completed",
  done: "completed",
  cancelled: "cancelled",
  canceled: "cancelled",
  abandoned: "cancelled",
  dropped: "cancelled",
};

/** Ohne Angabe ist eine Aufgabe offen; ein unbekannter Status macht den Stand unlesbar, nicht heimlich offen. */
function statusOf(value: unknown): SessionTaskStatus | null {
  if (value === undefined || value === null) return "pending";
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/^todo_status_/, "").replace(/[\s-]+/g, "_");
  return STATUS[key] ?? null;
}

function taskOf(value: unknown): TaskReading | null {
  const row = asRecord(value);
  if (!row) return null;
  const text = [row.content, row.text, row.title, row.subject, row.step].find((t): t is string => typeof t === "string" && t.trim() !== "");
  const status = typeof row.done === "boolean" && row.status === undefined ? (row.done ? "completed" : "pending") : statusOf(row.status);
  if (!status || (text === undefined && row.status === undefined)) return null;
  const description = typeof row.description === "string" && row.description.trim() ? oneLine(row.description, TASK_DESCRIPTION_MAX) : null;
  const id = typeof row.id === "number" || (typeof row.id === "string" && row.id.trim()) ? String(row.id).slice(0, 80) : null;
  return {
    ...(id ? { id } : {}),
    title: text === undefined ? UNTITLED : oneLine(text, TASK_TITLE_MAX),
    ...(description ? { description } : {}),
    status,
  };
}

/** Alle Zeilen oder keine — eine halb gelesene Liste wäre ein erfundener Stand. */
function tasksOf(items: unknown): TaskReading[] | null {
  if (!Array.isArray(items)) return null;
  const tasks = items.map(taskOf);
  return tasks.every((t): t is TaskReading => t !== null) ? tasks : null;
}

function fromPhases(phases: unknown): TaskReading[] | null {
  if (!Array.isArray(phases)) return null;
  const parts = phases.map((phase) => tasksOf(asRecord(phase)?.tasks));
  return parts.every((p): p is TaskReading[] => p !== null) ? parts.flat() : null;
}

function fromRecord(value: unknown): TaskReading[] | null {
  const row = asRecord(value);
  return row ? (tasksOf(row.todos) ?? fromPhases(row.phases)) : null;
}

/** `- [x] Text`: die Schreibweise von omp, pi und `hubctl plan`. */
export function taskFromCheckbox(marker: string, raw: string): TaskReading | null {
  const dropped = /\s+\(dropped\)\s*$/.exec(raw);
  const doing = /\s+\(in progress\)\s*$/.exec(raw);
  const title = oneLine(dropped ? raw.slice(0, dropped.index) : doing ? raw.slice(0, doing.index) : raw, TASK_TITLE_MAX);
  if (!title) return null;
  if (/x/i.test(marker)) return { title, status: "completed" };
  if (marker === "/" || marker === ">") return { title, status: "in_progress" };
  if (marker === "-" || marker === "~") return { title, status: "cancelled" };
  return { title, status: doing ? "in_progress" : dropped ? "cancelled" : "pending" };
}

function fromCheckboxes(text: string): TaskReading[] | null {
  const tasks: TaskReading[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = LIST_LINE.exec(line);
    if (!match) continue;
    const task = taskFromCheckbox(match[1] ?? " ", match[2] ?? "");
    if (!task) return null;
    tasks.push(task);
  }
  return tasks;
}

function fromText(content: string): TaskReading[] | null {
  const trimmed = content.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const tasks = Array.isArray(parsed) ? tasksOf(parsed) : fromRecord(parsed);
      if (tasks) return tasks;
    } catch {
      /* abgeschnittenes JSON ist unlesbar */
    }
  }
  return fromCheckboxes(content);
}

function readTaskResult(call: PlanCall, text: string): PlanReading | null {
  const { input } = call;
  const title = typeof input.subject === "string" && input.subject.trim() ? oneLine(input.subject, TASK_TITLE_MAX) : null;
  const description = typeof input.description === "string" && input.description.trim() ? oneLine(input.description, TASK_DESCRIPTION_MAX) : null;
  if (/^taskcreate$/i.test(call.tool)) {
    const id = /Task #([\w-]+) created successfully/.exec(text)?.[1];
    return id && title ? { kind: "add", task: { id, title, ...(description ? { description } : {}), status: "pending" } } : null;
  }
  const id = typeof input.taskId === "string" || typeof input.taskId === "number" ? String(input.taskId) : null;
  // Eine abgelehnte Änderung kommt ohne Fehlermarke zurück; nur diese Zeile bestätigt sie.
  if (!id || !text.includes(`Updated task #${id}`)) return null;
  const status = input.status === undefined ? undefined : input.status === "deleted" ? "deleted" : statusOf(input.status);
  if (status === null) return null;
  return { kind: "change", id, ...(status ? { status } : {}), ...(title ? { title } : {}), ...(description ? { description } : {}) };
}

/** Der Plan, den ein Aufruf schon selbst nennt. */
function readUse(payload: Record<string, unknown>): PlanReading | null {
  // Ein Subagent führt seine eigene Liste — sie ersetzt nicht den Plan der Session.
  if (!LIST_TOOL.test(planToolName(payload)) || typeof payload.parentToolUseId === "string") return null;
  const input = asRecord(payload.input);
  const tasks = tasksOf(input?.todos);
  const title = typeof input?.title === "string" ? oneLine(input.title, TASK_TITLE_MAX) : "";
  return tasks ? { kind: "list", tasks, merge: input?.merge === true, ...(title ? { title } : {}) } : null;
}

function readResult(event: PlanSource, call: PlanCall | undefined): PlanReading | null {
  const { payload } = event;
  if (payload.truncated === true || event.blobRef || payload.isError === true) return null;
  const tool = planToolName(payload) || call?.tool || "";
  const text = typeof payload.content === "string" ? payload.content : typeof payload.output === "string" ? payload.output : "";
  if (TASK_TOOL.test(tool)) return call ? readTaskResult(call, text) : null;
  if (!LIST_TOOL.test(tool) || typeof payload.parentToolUseId === "string") return null;
  // Ein leeres Ergebnis ist kein geleerter Plan: pi vergisst seine Liste mit dem Prozess.
  const tasks = fromRecord(payload.details) ?? fromText(text);
  return tasks?.length ? { kind: "list", tasks, merge: false } : null;
}

/** Ein Ereignis lesen. `call` ist der gemerkte Aufruf zu einem Ergebnis. */
export function readPlanEvent(event: PlanSource, call: PlanCall | undefined): PlanReading | null {
  if (event.type === "tool_use") return readUse(event.payload);
  return event.type === "tool_result" ? readResult(event, call) : null;
}
