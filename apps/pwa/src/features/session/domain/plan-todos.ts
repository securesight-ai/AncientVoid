import type { SessionEvent } from "./session-event.ts";

/**
 * EPIC-P119 T119.8: der Planstand kommt aus Batch-Aufrufen (`input.todos`)
 * und aus dem Ergebnis op-basierter Werkzeuge (`todo` in pi und omp).
 * Unlesbares oder abgeschnittenes Ergebnis zählt nicht — der vorige Stand bleibt.
 */

export interface PlanTodo {
  content?: unknown;
  status?: unknown;
  text?: unknown;
  done?: unknown;
}

const TODO_TOOL = /^(todo|todo[_-]?write|todo[_-]?update|update[_-]?todos?)$/i;
const LIST_LINE = /^\s*[-*+]\s*\[([^\]])\]\s*(.*)$/;

function toolNameOf(payload: Record<string, unknown>): string {
  if (typeof payload.tool === "string") return payload.tool;
  if (typeof payload.name === "string") return payload.name;
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function fromBatch(items: unknown): PlanTodo[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  return items as PlanTodo[];
}

function fromPiTodos(items: unknown): PlanTodo[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const todos: PlanTodo[] = [];
  for (const item of items) {
    const row = asRecord(item);
    if (!row) return null;
    if (typeof row.content === "string" || typeof row.status === "string") {
      todos.push(row);
      continue;
    }
    if (typeof row.text !== "string" || typeof row.done !== "boolean") return null;
    todos.push({ content: row.text, status: row.done ? "completed" : "pending" });
  }
  return todos;
}

function fromPhases(phases: unknown): PlanTodo[] | null {
  if (!Array.isArray(phases) || phases.length === 0) return null;
  const todos: PlanTodo[] = [];
  for (const phase of phases) {
    const row = asRecord(phase);
    if (!row || !Array.isArray(row.tasks)) return null;
    for (const task of row.tasks) {
      const item = asRecord(task);
      if (!item || typeof item.content !== "string") return null;
      todos.push({ content: item.content, status: typeof item.status === "string" ? item.status : "pending" });
    }
  }
  return todos.length > 0 ? todos : null;
}

function fromDetails(details: unknown): PlanTodo[] | null {
  const row = asRecord(details);
  if (!row) return null;
  return fromPiTodos(row.todos) ?? fromPhases(row.phases) ?? fromBatch(row.todos);
}

function statusOfMarker(marker: string, text: string): { status: string; text: string } {
  const dropped = /\s+\(dropped\)\s*$/.exec(text);
  const doing = /\s+\(in progress\)\s*$/.exec(text);
  const clean = (dropped ? text.slice(0, dropped.index) : doing ? text.slice(0, doing.index) : text).trim();
  if (marker === "x" || marker === "X") return { status: "completed", text: clean };
  if (marker === "/" || marker === ">") return { status: "in_progress", text: clean };
  if (marker === "-" || marker === "~") return { status: "abandoned", text: clean };
  if (doing) return { status: "in_progress", text: clean };
  if (dropped) return { status: "abandoned", text: clean };
  return { status: "pending", text: clean };
}

function fromList(text: string): PlanTodo[] | null {
  const todos: PlanTodo[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = LIST_LINE.exec(line);
    if (!match) continue;
    const parsed = statusOfMarker(match[1] ?? " ", match[2] ?? "");
    if (!parsed.text) return null;
    todos.push({ content: parsed.text, status: parsed.status });
  }
  return todos.length > 0 ? todos : null;
}

function fromContent(content: unknown): PlanTodo[] | null {
  if (typeof content !== "string" || !content.trim()) return null;
  const trimmed = content.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const row = asRecord(parsed);
      const fromJson = row ? (fromDetails(row) ?? fromBatch(row.todos) ?? fromPhases(row.phases)) : fromBatch(parsed);
      if (fromJson) return fromJson;
    } catch {
      /* abgeschnittenes JSON ist unlesbar */
    }
  }
  return fromList(content);
}

function todosFromUse(event: SessionEvent): PlanTodo[] | null {
  if (event.type !== "tool_use") return null;
  const payload = event.payload;
  if (!TODO_TOOL.test(toolNameOf(payload))) return null;
  const input = asRecord(payload.input);
  return fromBatch(input?.todos);
}

function todosFromResult(event: SessionEvent, names: Map<string, string>): PlanTodo[] | null {
  if (event.type !== "tool_result") return null;
  const payload = event.payload;
  if (payload.truncated === true || event.blobRef) return null;
  const id = typeof payload.toolUseId === "string" ? payload.toolUseId : "";
  const tool = toolNameOf(payload) || (id ? names.get(id) ?? "" : "");
  if (!TODO_TOOL.test(tool)) return null;
  return fromDetails(payload.details) ?? fromContent(payload.content);
}

/** Letzter lesbarer Planstand je Zeitpunkt im laufenden Zug. */
export function planSnapshots(turn: readonly SessionEvent[]): { ts: number; todos: PlanTodo[] }[] {
  const names = new Map<string, string>();
  const snapshots: { ts: number; todos: PlanTodo[] }[] = [];
  for (const event of turn) {
    if (event.type === "tool_use") {
      const id = typeof event.payload.id === "string" ? event.payload.id : "";
      const name = toolNameOf(event.payload);
      if (id && name) names.set(id, name);
      const todos = todosFromUse(event);
      if (todos) snapshots.push({ ts: Date.parse(event.ts), todos });
      continue;
    }
    const todos = todosFromResult(event, names);
    if (todos) snapshots.push({ ts: Date.parse(event.ts), todos });
  }
  return snapshots;
}
