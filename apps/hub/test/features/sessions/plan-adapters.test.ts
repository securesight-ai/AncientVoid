import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPlanState, foldPlan, type EmittedEvent, type NormalizedEvent } from "@ancientvoid/contracts";
import { UpdateMapper } from "../../../../../packages/adapters/acp/src/normalize.ts";
import { normalizeClaudeLine } from "../../../../../packages/adapters/claude/src/normalize.ts";
import { planEvent } from "../../../../../packages/adapters/codex/src/app-server-events.ts";
import { normalizeCodexLine } from "../../../../../packages/adapters/codex/src/normalize.ts";
import { normalizeOpencodeLine } from "../../../../../packages/adapters/opencode/src/normalize.ts";
import { createPiStream } from "../../../../../packages/adapters/pi/src/normalize.ts";

/** ADR-0174: jeder Agent in seiner eigenen Form, ein Plan. Was hier steht, ist die Ausgabe der CLI, nicht die des Adapters. */
const planOf = (events: EmittedEvent[]) =>
  foldPlan(
    createPlanState("s"),
    events.map((e, i): NormalizedEvent => ({ seq: i + 1, ts: "2026-12-28T12:00:00.000Z", sessionId: "s", type: e.type, summary: e.summary, payload: e.payload ?? {}, blobRef: null })),
  ).plan?.tasks.map((t) => `${t.title}:${t.status}`);
const EXPECTED = ["Datei lesen:completed", "Antwort schreiben:pending"];
const todos = [{ content: "Datei lesen", status: "completed", priority: "high" }, { content: "Antwort schreiben", status: "pending", priority: "medium" }];
const pi = (records: unknown[]) => createPiStream().push(records.map((r) => `${JSON.stringify(r)}\n`).join(""));

describe("Pläne aller Agenten über eine Normalisierung", () => {
  it.each<[string, () => EmittedEvent[]]>([
    ["Claude Code, Aufgaben-Werkzeuge (Mitschnitt 2.1.330)", () =>
      readFileSync(new URL("../../../../../packages/adapters/claude/test/fixtures/task-tools.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean).flatMap((line) => normalizeClaudeLine(JSON.parse(line)))],
    ["Claude Code, TodoWrite", () => normalizeClaudeLine({ type: "assistant", message: { content: [{ type: "tool_use", id: "t", name: "TodoWrite", input: { todos } }] } })],
    ["Codex app-server", () => [planEvent([{ step: "Datei lesen", status: "completed" }, { step: "Antwort schreiben", status: "pending" }])]],
    ["Codex exec", () => normalizeCodexLine({ type: "item.updated", item: { id: "p", type: "todo_list", items: [{ text: "Datei lesen", completed: true }, { text: "Antwort schreiben", completed: false }] } })],
    ["OpenCode", () => normalizeOpencodeLine({ type: "tool_use", sessionID: "x", part: { type: "tool", tool: "todowrite", callID: "call_1", state: { status: "completed", input: { todos }, output: JSON.stringify(todos, null, 2) } } })],
    ["ACP (OpenCode, FreeHand, Copilot)", () => new UpdateMapper("acp").map({ sessionUpdate: "plan", entries: todos } as never)],
    ["pi, todowrite des Hubs", () => pi([
      { type: "message_update", assistantMessageEvent: { type: "toolcall_end", toolCall: { id: "c", name: "todowrite", arguments: { todos } } } },
      { type: "tool_execution_end", toolCallId: "c", toolName: "todowrite", result: { content: [{ type: "text", text: JSON.stringify({ todos }) }], details: { todos } }, isError: false },
    ])],
    ["pi, op-basiertes todo", () => pi([
      { type: "message_update", assistantMessageEvent: { type: "toolcall_end", toolCall: { id: "c", name: "todo", arguments: { action: "toggle", id: 1 } } } },
      { type: "tool_execution_end", toolCallId: "c", toolName: "todo", result: { content: [{ type: "text", text: "ok" }], details: { todos: [{ id: 1, text: "Datei lesen", done: true }, { id: 2, text: "Antwort schreiben", done: false }] } }, isError: false },
    ])],
  ])("%s", (_name, events) => {
    expect(planOf(events())).toEqual(EXPECTED);
  });
});
