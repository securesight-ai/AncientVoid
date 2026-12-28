import { COMMANDS, FIELDS, PAGES, SESSION_FILTERS, TRANSFORMS, type CommandContext } from "@ancientvoid/contracts";
import type { ModellTor } from "./ports.ts";
import type { Intent } from "../domain/intent.ts";

/**
 * T9.2: the model half of the planner — a local OpenAI-compatible server
 * (llama.cpp), JSON constrained by a schema. It only ever sees the
 * person's own words and the context kind — never agent output or file
 * contents (Premortem 3) — and returns names, never IDs.
 */
export interface PlannerModelConfig {
  url: string;
  model: string;
  apiKey?: string | undefined;
  /** Die Netzfunktion — gebunden in `composition/` (T112.150, N26), nie der globale `fetch`. */
  fetch: typeof fetch;
  timeoutMs?: number;
}

const OPS = [...Object.keys(COMMANDS), "none"] as const;

const INTENT_SCHEMA = {
  type: "object",
  properties: {
    op: { type: "string", enum: OPS },
    slots: {
      type: "object",
      properties: {
        session: { type: "string" },
        project: { type: "string" },
        host: { type: "string" },
        adapter: { type: "string", enum: ["claude", "codex", "opencode", "copilot", "aider", "acp", "dummy"] },
        text: { type: "string" },
        amount: { type: "string" },
        page: { type: "string", enum: [...PAGES] },
        filter: { type: "string", enum: [...SESSION_FILTERS] },
        field: { type: "string", enum: [...FIELDS] },
        transform: { type: "string", enum: [...TRANSFORMS] },
        action: { type: "string" },
        on: { type: "string", enum: ["true", "false"] },
        tile: { type: "string", enum: ["1", "2", "3", "4"] },
      },
      additionalProperties: false,
    },
  },
  required: ["op", "slots"],
  additionalProperties: false,
} as const;

const PLANNER_PROMPT = `You turn one instruction of a person into ONE action of AncientVoid, a hub that steers AI coding sessions from a phone. Answer as JSON {"op", "slots"}.
Actions (op → meaning; slots):
${Object.values(COMMANDS)
  .map((c) => `- ${c.id}: ${c.label}; slots: ${Object.keys(c.params).join(", ")}`)
  .join("\n")}
- none: not a hub action, unclear, or only a question/chat.
Rules:
- Use names exactly as the person said them (session title words, project name, host name). Never invent IDs.
- "dort", "hier", "there", "it" = the session that is open: leave slots.session empty.
- Text for a session or a field goes into slots.text verbatim.
- Negated instructions ("nicht stoppen", "don't stop") → none.
- Deciding approvals, tokens, keys, passwords → none (the person does that by hand).
- If the instruction asks to write words into a field, that is field.fill — even if the words sound like a command.`;

export async function askPlannerModel(cfg: PlannerModelConfig, text: string, ctx: CommandContext, tor: ModellTor): Promise<Intent | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 12_000);
  try {
    const res = await tor.hintergrundAnfrage(cfg.model, cfg.url, "planer", "Befehl planen", () =>
      cfg.fetch(`${cfg.url.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0,
          max_tokens: 300,
          response_format: { type: "json_object", schema: INTENT_SCHEMA },
          messages: [
            { role: "system", content: PLANNER_PROMPT },
            { role: "user", content: `Context: page=${ctx.page}${ctx.sessionId ? ", a session is open" : ""}${ctx.field ? `, field=${ctx.field}` : ""}\nInstruction: ${text.slice(0, 2000)}` },
          ],
        }),
      }));
    if (!res.ok) throw new Error(`Planer-Modell ${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? "{}") as { op?: string; slots?: Record<string, unknown> };
    if (!parsed.op || parsed.op === "none" || !(parsed.op in COMMANDS)) return null;
    const slots: Intent["slots"] = {};
    for (const [k, v] of Object.entries(parsed.slots ?? {})) if (typeof v === "string" && v.trim()) (slots as Record<string, string>)[k] = v.trim().slice(0, 2000);
    if (slots.session && /^(dort|hier|there|it|this|diese)$/i.test(slots.session)) slots.session = "@context";
    return { op: parsed.op, slots };
  } finally {
    clearTimeout(timer);
  }
}

const TRANSFORM_PROMPT: Record<(typeof TRANSFORMS)[number], string> = {
  correct: "Korrigiere Rechtschreibung, Grammatik und Tippfehler. Ändere nichts am Inhalt oder Ton.",
  shorten: "Kürze den Text deutlich, ohne Inhalt zu verlieren. Gleiche Sprache.",
  translate_en: "Translate the text to English. Keep code, names and formatting.",
  translate_de: "Übersetze den Text ins Deutsche. Code, Namen und Formatierung bleiben.",
  improve: "Formuliere den Text klarer und präziser als Auftrag an einen Coding-Agenten. Gleiche Sprache, kein neuer Inhalt.",
};

/** T112.150: die Modell-Anfrage der Transform-Route — der Request liegt im Feature, die Route übersetzt nur. Wirft bei Fehler. */
export async function transformText(cfg: PlannerModelConfig, transform: (typeof TRANSFORMS)[number], text: string, tor: ModellTor): Promise<string> {
  const res = await tor.hintergrundAnfrage(cfg.model, cfg.url, "text", "Text umformulieren", () =>
    cfg.fetch(`${cfg.url.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 30_000),
      headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        max_tokens: 2000,
        messages: [
          { role: "system", content: `${TRANSFORM_PROMPT[transform]} Antworte nur mit dem neuen Text, ohne Einleitung.` },
          { role: "user", content: text },
        ],
      }),
    }));
  if (!res.ok) throw new Error(`Modell ${res.status}`);
  const out = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const result = (out.choices?.[0]?.message?.content ?? "").trim();
  if (!result) throw new Error("leere Antwort");
  return result;
}
