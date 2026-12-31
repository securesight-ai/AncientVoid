import { z } from "zod";
import { ModelPrice } from "./pricing.ts";
import { promptWithAttachments, type PromptAttachment, type SlashCommand, type WorkerProcess } from "@ancientvoid/contracts";
import type { JsonRpcConnection as AcpConnection } from "@ancientvoid/adapter-jsonrpc";
import type { UpdateMapper } from "./normalize.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const run = promisify(execFile);

/**
 * ACP adapter (T7.2, ADR-0018 §3): one Agent Client Protocol harness per
 * session, as a persistent worker (tmux pipe mode, ADR-0013 Nachtrag).
 * Tool permissions come back as `session/request_permission` and are
 * decided on the phone (`ctx.requestToolPermission`).
 *
 * Config (hub.config.json → adapters[].config):
 *   preset:  "copilot" | "opencode" | "dsh" | "maki" | "omp" — known command lines (below),
 *   command: the agent command line (overrides the preset),
 *   env:     extra environment for the agent,
 *   label:   name in summaries and errors (default: preset or "acp"),
 *   permissions: "hub" (default) — ask the phone; "reject" — deny all,
 *   model:   model when the session names none (see `pickModel`),
 *   stuckTurnMs: BUG-0032 — a busy turn with no agent message for this
 *             long is cancelled (`session/cancel`) and, if that stays
 *             unanswered too, force-ended. 0 disables. A pending
 *             permission request disarms it (waiting for the phone is
 *             not being stuck). Default 30 min.
 */

/** ACP ToolKind → the tool name shown on the approval card. */
export const KIND_LABEL: Record<string, string> = {
  execute: "Shell",
  edit: "Bearbeiten",
  read: "Lesen",
  delete: "Löschen",
  move: "Verschieben",
  search: "Suchen",
  fetch: "Web-Abruf",
  think: "Denken",
  switch_mode: "Modus wechseln",
};

/** Known ACP harnesses. The opencode preset makes it ask for edits and
 * shell commands — by default it would run them unasked (ADR-0018). dsh
 * runs its tools in an OS sandbox; in `read-only` every write or command
 * that needs more asks for escalation — on the phone (T7.5, live verified). */
export const ACP_PRESETS = {
  // Ohne vermessene Modell- und Bildoption werden nur Text und die CLI-Voreinstellung angeboten.
  qwen: { command: ["qwen", "--acp"], env: {}, models: false, images: false },
  kimi: { command: ["kimi", "acp"], env: {}, models: false, images: false },
  vibe: { command: ["vibe-acp"], env: {}, models: false, images: false },
  goose: { command: ["goose", "acp"], env: {}, models: false, images: false },
  cline: { command: ["cline", "--acp"], env: {}, models: false, images: false },
  openhands: { command: ["openhands", "acp"], env: {}, models: false, images: false },
  crush: { command: ["crush", "acp"], env: {}, models: false, images: false },
  openclaw: { command: ["openclaw", "acp"], env: {}, models: false, images: false },
  // copilot 1.0.88 offers no model option over ACP (checked live 2026-09-24).
  copilot: { command: ["copilot", "--acp"], env: {}, models: false },
  opencode: {
    command: ["opencode", "acp"],
    env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: "ask", bash: "ask", webfetch: "ask" } }) },
  },
  // dsh 0.2.1 answers initialize with promptCapabilities.image=false: images reach it as
  // the OCR text of the attachment (live checked 2026-10-21), not as image blocks.
  dsh: { command: ["dsh", "--profile", "acp"], env: { DSH_PERMISSION_MODE: "read-only" }, images: false },
  // maki 0.6.5 (maki.sh): `maki acp` fragt Rechte im Client ab, `question` wird zum ACP-Formular.
  // Provider/Thinking kommen aus ~/.config/maki (providers.toml, init.lua); Key per envFiles.
  maki: { command: ["maki", "acp"], env: {} },
  // oh-my-pi (omp 18.13.3, a pi fork): `omp acp` answers initialize with loadSession and session fork/resume/list
  // (live 2026-10-28). Credentials come from ~/.omp or the provider's env var (ZHIPU_API_KEY via envFiles).
  omp: { command: ["omp", "acp"], env: {} },
} as const satisfies Record<string, { command: string[]; env: Record<string, string>; models?: boolean; images?: boolean }>;

/** ADR-0042 (EPIC-P25 T25.2): slash commands each ACP harness provably
 * dispatches when the driver sends them as ordinary prompt text. Declared
 * only where the harness documents it — copilot's ACP server executes
 * built-in slash commands from a text block (docs.github.com …/acp-server,
 * picker commands excluded), omp dispatches its built-in registry in ACP
 * mode too (slash-command-internals.md). opencode: live verified
 * 17.11.2026 against 2.1.4 (BUG-0192) — "/compact" as prompt text ran as a
 * command (session_info_update _meta.opencode/compaction "started"→
 * "completed", reason "manual"; no model turn about the word), and the
 * agent advertises /init, /review, /compact via available_commands_update;
 * the ACP spec defines command invocation as command text inside a regular
 * prompt (agentclientprotocol.com/protocol/v1/slash-commands). "/new" is
 * opencode's own client-side command, no agent command — never declarable.
 * dsh/maki: no driven-mode evidence yet → nothing declared, the PWA says
 * so (fail loud, T25.6). */
export const ACP_PRESET_COMMANDS: Record<string, readonly SlashCommand[]> = {
  copilot: [
    { name: "/compact", description: "Verlauf komprimieren", scope: "both" },
    { name: "/usage", description: "Gemessene Nutzung anzeigen", scope: "both" },
  ],
  omp: [
    // OMP 19.1.1 advertises and dispatches /fresh in ACP mode.
    { name: "/fresh", description: "Frischen Provider-Kontext starten", scope: "both" },
    { name: "/compact", description: "Kontext komprimieren, optional mit Anleitung", scope: "both" },
  ],
  opencode: [
    { name: "/init", description: "Geführtes AGENTS.md-Setup starten", scope: "both" },
    { name: "/review", description: "Änderungen reviewen (commit|branch|pr, sonst uncommitted)", scope: "both" },
    { name: "/compact", description: "Session komprimieren", scope: "both" },
  ],
};

/** maki über den ACP-Pfad (ADR-0042/P25): /new öffnet eine frische ACP-
 * Session — live belegt 2026-10-30 gegen maki 0.6.5 (BUG-0079). Die frühere
 * init.lua-Brücke ist für ACP tot: maki feuert agent.user_message dort nie
 * und run_command braucht eine UI. /compact und /rename sind nicht mehr
 * deklariert — ADR-0042 deklariert nur, was belegt ausgeführt wird. */
export const MAKI_BRIDGE_COMMANDS: readonly SlashCommand[] = [
  { name: "/new", description: "Neue maki-Session mit frischem Kontext", scope: "both" },
];

export const AcpConfig = z.object({
  preset: z.enum(["copilot", "opencode", "dsh", "maki", "omp", "qwen", "kimi", "vibe", "goose", "cline", "openhands", "crush", "openclaw"]).optional(),
  command: z.array(z.string().min(1)).min(1).optional(),
  env: z.record(z.string(), z.string()).default({}),
  /** Umgebungsvariable → Datei mit dem Wert (`~/` aufgelöst); Schlüssel stehen so nie in der Config. */
  envFiles: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string().min(1)).default({}),
  label: z.string().min(1).optional(),
  permissions: z.enum(["hub", "reject"]).default("hub"),
  model: z.string().min(1).optional(),
  /** How long initialize/session setup may take (npx may download first). */
  startupTimeoutMs: z.number().int().positive().default(120_000),
  /** ACP kennt kein Lenken im laufenden Zug. Bietet ein Agent dafür eine Erweiterungsmethode an (`_…`, Parameter wie
   * `session/prompt`), nennt die Config sie hier; erst dann sagt der Adapter `midTurnInput` zu (ADR-0085/0114). */
  steerMethod: z.string().regex(/^_[\w./-]+$/).optional(),
  /** ADR-0174: `false` für einen Agenten ohne Aufgaben-Werkzeug (FreeHand 0.1.4) — der Hub nennt ihm dann `hubctl plan`. */
  planTool: z.boolean().default(true),
  /**
   * Plan Schritt 9 (Punkt 2, Teil 2): Ordner, in dem genau dieser Harness seine Gesprächskopien hält,
   * und der Befehl, mit dem er eine davon vergisst (FreeHand: `freehand sessions rm -y <kenner>`).
   * Ohne diese Angabe deklariert der Adapter nichts — eine Fähigkeit, die Dateien löscht, wird nicht
   * still nebenbei aktiv.
   */
  conversationCopies: z.object({
    ordner: z.string().min(1),
    removeArgv: z.array(z.string().min(1)).min(2).max(8),
  }).optional(),
  /** BUG-0032: silence window within a busy turn before the hub cancels. */
  stuckTurnMs: z.number().int().min(0).default(1_800_000),
  /** ADR-0042/P25: maki dispatcht Commands im getriebenen Modus nur mit der
   *  init.lua-Brücke auf dem Host. Die Brücke ist Rechner-Config — erst
   *  dieses Flag deklariert Commands für diese Registration; ohne Flag
   *  bleibt die Liste leer (fail loud für Hosts ohne Brücke). */
  bridgeCommands: z.boolean().default(false),
  /** ADR-0032: context window of the models this instance runs — nobody
   * reports it in band; configured here, shown as a percentage then. */
  contextWindowTokens: z.number().int().positive().optional(),
  /** ADR-0032: per-model context windows — substring-matched over the
   * wanted model and the agent's raw value; wins over the built-in table
   * (@ancientvoid/models, Quelle models.dev). */
  contextWindows: z.record(z.string().min(1), z.number().int().positive()).default({}),
  /** ADR-0158: der Agent nimmt die Denkstufe als ACP-Option (`category: "thought_level"`) an — erst dann sagt der Adapter
   * `effortChoice` zu. Welche Stufen ein Modell hat, nennt `modelsCommand` (JSON). */
  effortChoice: z.boolean().default(false),
  /** Model catalog for the start form: a command printing one
   * `provider/model` per line. Derived for opencode (`opencode models`).
   * Oder JSON: eine Liste `{id, label?, efforts?, defaultEffort?}` — so nennt ein Agent die Denkstufen je Modell (ADR-0158). */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
  /** Token-Abrechnung (Provider ohne Abo-Kontingent, z. B. DeepSeek): USD je 1 Mio. Token, Teilstring-Schlüssel
   * über Modell-ID. Gesetzt → der Adapter schätzt `costUsd` je Zug (`costSource: "estimated"`). */
  pricing: z.record(z.string().min(1), ModelPrice).default({}),
});

export const PROTOCOL_VERSION = 1;
/** How long a wanted model may take to appear in the agent's list. */
export const MODEL_WAIT_MS = 5_000;
/** BUG-0033: buffered chunks go to the tail live while the turn runs —
 * the phone sees the agent working instead of silence until turn end. */
export const LIVE_FLUSH_MS = 1_500;
/** So lange darf der Agent brauchen, um eine Nachricht für den laufenden Zug anzunehmen. */
export const STEER_TIMEOUT_MS = 10_000;

/** What `session/new` says about models: the config option (ACP) or the
 * older `models` block (unstable API, still used by some agents). */
export interface SessionModels {
  configOptions?: { id: string; category?: string | null; currentValue?: unknown; options?: ({ value: string; name?: string } | { group?: string; options?: { value: string; name?: string }[] })[] }[];
  models?: { currentModelId?: string; availableModels?: { modelId: string; name?: string }[] } | null;
}

/**
 * ADR-0018 modelChoice "start": the wanted model → how to set it. Matches
 * the offered value, its name, or `provider/model` against a value that is
 * a JSON pair (dsh: `["gpubox","qwen3-coder"]`). Nothing matches → null, and
 * the caller says so visibly instead of running on another model.
 */
export function pickModel(res: SessionModels, wanted: string): { method: string; params: Record<string, unknown>; value: string } | null {
  const same = (value: string, name?: string) => {
    if (value === wanted || name === wanted) return true;
    try {
      const pair = JSON.parse(value) as unknown;
      return Array.isArray(pair) && pair.length === 2 && `${pair[0]}/${pair[1]}` === wanted;
    } catch {
      return false;
    }
  };
  const option = res.configOptions?.find((o) => o.category === "model" || o.id === "model");
  if (option) {
    const flat = (option.options ?? []).flatMap((o) => ("value" in o ? [o] : (o.options ?? [])));
    const hit = flat.find((o) => same(o.value, o.name));
    if (hit) return { method: "session/set_config_option", params: { configId: option.id, value: hit.value }, value: hit.value };
  }
  const model = res.models?.availableModels?.find((m) => same(m.modelId, m.name));
  if (model) return { method: "session/set_model", params: { modelId: model.modelId }, value: model.modelId };
  return null;
}

/** ADR-0158: die Denkstufe einer Sitzung → der Aufruf, der sie setzt; null, wenn der Agent sie (für dieses Modell) nicht anbietet. */
export function pickEffort(res: SessionModels, effort: string): { configId: string; value: string } | null {
  const option = res.configOptions?.find((o) => o.category === "thought_level");
  const flat = (option?.options ?? []).flatMap((o) => ("value" in o ? [o] : (o.options ?? [])));
  return option && flat.some((o) => o.value === effort) ? { configId: option.id, value: effort } : null;
}

/** Dasselbe für eine laufende Session: die jüngste Meldung des Agenten geht vor der Antwort auf session/new|load. */
export function effortCall(state: AgentSession, effort: string): { configId: string; value: string } | null {
  return (state.configOptions ? pickEffort({ configOptions: state.configOptions }, effort) : null) ?? pickEffort(state.offered ?? {}, effort);
}

/** Kennt der Agent überhaupt Denkstufen? Nach einer Übernahme (Hub-Neustart) ist das Angebot unbekannt: false. */
export function knowsEfforts(state: AgentSession): boolean {
  return [state.configOptions, state.offered?.configOptions].some((options) => options?.some((o) => o.category === "thought_level"));
}

/** T7.10: prompt blocks — images as image content if the agent takes them. */
export async function promptBlocks(text: string, attachments: readonly PromptAttachment[] | undefined, images: boolean): Promise<Record<string, unknown>[]> {
  const native = images ? (attachments ?? []).filter((a) => a.kind === "image" && a.bytes <= 10 * 1024 * 1024) : [];
  const { readFile } = await import("node:fs/promises");
  const blocks: Record<string, unknown>[] = [{ type: "text", text: promptWithAttachments(text, attachments, new Set(native.map((a) => a.id))) }];
  for (const a of native) blocks.push({ type: "image", mimeType: a.mimeType, data: (await readFile(a.path)).toString("base64") });
  return blocks;
}

export interface AgentSession {
  proc: WorkerProcess;
  conn: AcpConnection;
  acpSessionId: string | null;
  busy: boolean;
  mapper: UpdateMapper;
  healthy: boolean;
  /** Stop läuft (stop() tötet den Prozess): der Exit macht die Session dann
   * absichtlich zu — nicht weckbar (EPIC-P35, dormant-on-exit). */
  stopping?: boolean;
  /** From initialize: the agent takes image content blocks. */
  images: boolean;
  /** Tool calls seen in updates — some agents (dsh) ask with the id only. */
  calls: Map<string, ToolCallInfo>;
  activeTools: Set<string>;
  /** Latest `config_option_update` — can be newer than the session/new answer. */
  configOptions: SessionModels["configOptions"];
  /** ADR-0061: what session/new|load offered — the basis for a later model switch. */
  offered?: SessionModels;
  onConfig: (() => void) | null;
  /** BUG-0032: every runTurn bump; a stale turn's late answers are ignored. */
  turnSeq: number;
  /** Zuletzt gewähltes Modell — Grundlage des Preises (`cfg.pricing`). */
  model?: string;
  /** BUG-0036: session/load re-notifies the whole history — map+emit stay
   * off until the load answered; the hub's tail already has it all. */
  replay: boolean;
  stuckTimer: ReturnType<typeof setTimeout> | null;
  /** BUG-0293: Trailing-Flush nach dem letzten Update — harness-getriebene
   * Züge (Hintergrund-Ergebnisse, Nacharbeit nach Gate-Antwort) laufen ohne
   * ausstehenden Hub-Prompt und enden oft mit reiner Textnachricht; ohne
   * diesen Debounce hätte der Mapper-Puffer dann keinen Trigger mehr. */
  trailingFlush: ReturnType<typeof setTimeout> | null;
  /** Open permission requests — the agent waits for the phone, not stuck. */
  pendingPermissions: number;
  /** Prompts sent while a turn runs — delivered when it ends (FIFO). */
  queued: { text: string; attachments?: readonly PromptAttachment[] }[];
}

export type ToolCallInfo = { toolCallId?: string; title?: string | null; name?: string | null; kind?: string | null; rawInput?: unknown };

/** Der gemeinsame Stand eines ACP-Adapters (aus `config`), den die Sitzungs- und Turn-Schritte teilen. */
export interface AcpCore {
  cfg: z.infer<typeof AcpConfig>;
  preset: (typeof ACP_PRESETS)[keyof typeof ACP_PRESETS] | undefined;
  command: string[];
  env: Record<string, string>;
  label: string;
  sessions: Map<string, AgentSession>;
  dormant: Map<string, { native: string }>;
}
