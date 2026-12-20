/**
 * EPIC-P119 T119.9: Batch-Plan für pi, dieselbe Form wie OpenCode `todowrite`.
 * pi lädt die Datei aus `~/.pi/agent/extensions/` (siehe install-todowrite.sh).
 * Parameter sind JSON Schema — pi prüft sie unabhängig von TypeBox.
 */

interface TodoRow {
  content: string;
  status: string;
}

const STATUSES = new Set(["pending", "in_progress", "completed", "cancelled", "abandoned"]);

function asTodos(value: unknown): TodoRow[] | null {
  if (!Array.isArray(value)) return null;
  const todos: TodoRow[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const row = item as { content?: unknown; status?: unknown };
    if (typeof row.content !== "string" || !row.content.trim()) return null;
    // Ohne Status ist der Eintrag offen. Ein unbekannter Status wäre heimlich „pending“
    // und ließe die Laufleiste hinter dem Plan des Modells zurückfallen.
    if (row.status === undefined) {
      todos.push({ content: row.content, status: "pending" });
      continue;
    }
    if (typeof row.status !== "string" || !STATUSES.has(row.status)) return null;
    todos.push({ content: row.content, status: row.status });
  }
  return todos;
}

export default function (pi: { registerTool: (tool: Record<string, unknown>) => void }) {
  let todos: TodoRow[] = [];

  pi.registerTool({
    name: "todowrite",
    label: "TodoWrite",
    description: "Write the full todo list for this turn. Pass todos: [{ content, status }] with status pending, in_progress, completed, cancelled or abandoned. Replaces the previous list.",
    promptSnippet: "todowrite: replace the session todo list",
    promptGuidelines: ["Use todowrite when you start or update a multi-step plan. Send the whole list every time."],
    parameters: {
      type: "object",
      properties: {
        todos: {
          type: "array",
          items: {
            type: "object",
            properties: {
              content: { type: "string" },
              status: { type: "string" },
            },
            required: ["content"],
          },
        },
      },
      required: ["todos"],
    },
    async execute(_toolCallId: unknown, params: { todos?: unknown }) {
      const next = asTodos(params.todos);
      if (!next) {
        return {
          content: [{ type: "text", text: "Error: todos must be [{ content, status }] with status pending, in_progress, completed, cancelled or abandoned" }],
          details: { todos: [...todos], error: "invalid todos" },
          isError: true,
        };
      }
      todos = next;
      return {
        content: [{ type: "text", text: JSON.stringify({ todos }) }],
        details: { todos: [...todos] },
      };
    },
  });
}
