/**
 * EPIC-P119 T119.9: Batch-Plan für pi, dieselbe Form wie OpenCode `todowrite`.
 * Der Adapter gibt sie jedem pi-Prozess mit `-e` mit (ADR-0174); für pi außerhalb des Hubs legt
 * install-todowrite.sh sie nach `~/.pi/agent/extensions/`.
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

interface PiApi {
  registerTool: (tool: Record<string, unknown>) => void;
  getAllTools: () => { name: string }[];
  on: (event: "session_start", handler: () => void) => void;
}

export default function (pi: PiApi) {
  let todos: TodoRow[] = [];

  // Zwei Extensions mit demselben Werkzeugnamen beenden pi beim Laden. Deshalb erst nach dem Laden
  // anmelden, und nur, wenn niemand sonst `todowrite` mitbringt.
  pi.on("session_start", () => {
    if (!pi.getAllTools().some((tool) => tool.name === "todowrite")) pi.registerTool(todowrite);
  });

  const todowrite = {
    name: "todowrite",
    label: "TodoWrite",
    description: "Write the full todo list for this turn. Pass todos: [{ content, status }] with status pending, in_progress, completed, cancelled or abandoned. Replaces the previous list.",
    // pi zeigt den Schnipsel hinter dem Namen („- todowrite: <Schnipsel>“): der Name gehört nicht hinein —
    // „todowrite: todowrite: …“ lehrt schwächeren Modellen ein verdoppeltes Werkzeugnamen-Muster.
    promptSnippet: "replace the session todo list for this turn",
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
  };
}
