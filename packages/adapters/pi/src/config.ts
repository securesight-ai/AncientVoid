import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { WorkerProcess } from "@ancientvoid/contracts";
import type { createPiRpc } from "./rpc.ts";

export const PiConfig = z.object({
  command: z.string().min(1).default("pi"),
  extraArgs: z.array(z.string()).default([]),
  /** Sagt pi, dass am anderen Ende ein Mensch liest und Rückfragen erwünscht sind (`ASK_USER_PROMPT`).
   *  Aus nur für Hubs, auf denen pi unbeaufsichtigt läuft. */
  askUser: z.boolean().default(true),
  /** Extra environment for every pi process — listing, turns, compaction. ADR-0054/0060
   *  pattern (like ACP): credentials reach the harness without landing in the config. */
  env: z.record(z.string(), z.string()).default({}),
  /** Umgebungsvariable → Datei mit dem Wert (`~/` aufgelöst); Schlüssel stehen so nie in der Config. */
  envFiles: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string().min(1)).default({}),
  /** Registered default `--model provider/id` (e.g. the gpubox qwen). A
   * session's own model choice (SessionSpec.model) always wins — without
   * either, pi runs its own default and the hub says so honestly. */
  model: z.string().min(1).optional(),
  /** ADR-0032: the model's context window in tokens, from pi's own
   * models.json (`contextWindow`) — pi does not report it in the stream.
   * ADR-0054: `contextWindows` löst pro Modell auf (Konfiguration schlägt
   * die kuratierte Tabelle) und gewinnt über den einzelnen Wert. */
  contextWindowTokens: z.number().int().positive().optional(),
  contextWindows: z.record(z.string().min(1), z.number().int().positive()).default({}),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog —
   * ohne Config bleibt die Modellwahl freie Eingabe. */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
  /** ADR-0041: where pi keeps its session files (adoption looks sessions up here). Default: pi's own. */
  sessionsDir: z.string().min(1).optional(),
  /** Zug um Zug (`pi -p`) oder ein langlebiger Steuerprozess (`pi --mode rpc`).
   * RPC ist der Weg, der Lenken mitten im Zug erlaubt, ohne je einen
   * Zweitprozess auf dieselbe native Session zu öffnen (BUG-0261). Voreinstellung
   * bleibt `oneshot`, bis der Live-Nachweis auf einem echten Hub erbracht ist —
   * so ist der Rückfall eine Zeile in hub.config.json, kein Rückbau. */
  mode: z.enum(["oneshot", "rpc"]).default("oneshot"),
  autoCompactAtPercent: z.union([z.number().int().min(1).max(99), z.literal(false)]).default(70),
  /** ADR-0174: pi bringt kein Plan-Werkzeug mit; der Adapter gibt jedem Prozess `todowrite` mit (`extensions/todowrite.ts`). */
  planTool: z.boolean().default(true),
});

export const PLAN_EXTENSION = fileURLToPath(new URL("../extensions/todowrite.ts", import.meta.url));

/**
 * pi hat kein Fragewerkzeug, und sein Systemprompt sagt nichts darüber, wer mitliest: Kopflos
 * gestartet riet das Modell lieber, als zu fragen (Nutzerfund 23.12.2026). Eine Frage ist hier
 * einfach die letzte Nachricht des Zugs.
 */
export const ASK_USER_PROMPT = [
  "You are talking with a person in a chat. They read your replies and can answer.",
  "If the request is ambiguous, or a decision is theirs to make (scope, design, anything hard to undo), ask one short, concrete question as your final message and end the turn. Their next message is the answer. Do not guess to avoid asking.",
  "Find out for yourself what the files or tools can tell you; ask only about what they cannot.",
  "If the person or the task tells you to work without questions, do that and state your assumptions at the end.",
].join("\n");

/** ADR-0041: start arguments of an adoption (set by the hub, never by the person). */
export const PiSessionArgs = z
  .object({
    resumeSessionId: z.string().min(1).optional(),
    /** Continue as a copy (`--fork`): the original stays untouched. First turn only. */
    forkSession: z.boolean().optional(),
    importHistory: z.boolean().optional(),
    /** ADR-0158: die im Hub gewählte Denkstufe; fehlt sie, gilt der Standard. */
    effort: z.string().min(1).optional(),
  })
  .optional();

/** Keep the imported window short: the phone needs "where do I stand", not three weeks of tool output. */
export const IMPORT_LIMIT = 200;
export type PiConfig = z.infer<typeof PiConfig>;

export interface SessionMeta {
  healthy: boolean;
  busy: boolean;
}


/**
 * BUG-0261 (Nachweis 2026-11-23): Lenken war bei Pi ein **zweiter**
 * `pi -p --session <dieselbe Datei>` — drei solcher Prozesse schrieben
 * gleichzeitig ins Arbeitsverzeichnis. pi bietet für genau diesen Fall einen
 * Steuerkanal: `pi --mode rpc` (docs/rpc.md) nimmt `prompt`, `steer`,
 * `follow_up` und `abort` als JSONL auf stdin. Ein Prozess pro Session, viele
 * Züge, Lenkung wirkt nach dem laufenden Tool-Aufruf vor dem nächsten
 * Modell-Aufruf (im pi-Eigentest gemessen: `queue_update` mitten im
 * `tool_execution_update`, Antwort `disposition: "queued"`).
 */
export interface PiWorker {
  proc: WorkerProcess;
  rpc: ReturnType<typeof createPiRpc>;
  running: boolean;
  settling: boolean;
  failed: boolean;
  nativeAutoCompaction: boolean;
  compactUncertain: boolean;
}

/** Der gemeinsame Stand eines pi-Adapters (aus `config`), den Laufzeit und Adapter teilen. */
export interface PiCore {
  cfg: PiConfig;
  env: Record<string, string>;
  procs: Map<string, WorkerProcess>;
  sessions: Map<string, SessionMeta>;
  sessionModels: Map<string, string | undefined>;
  /** ADR-0158: chosen thinking level per session (`pi --thinking`, `set_thinking_level`). */
  sessionStufen: Map<string, string | undefined>;
  sessionsDir: string;
  resumes: Map<string, { file: string; fork: boolean }>;
  arbeiter: Map<string, PiWorker>;
}
