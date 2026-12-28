import { z } from "zod";
import { SecondOpinionArgs, type Ack, type WorkerProcess } from "@ancientvoid/contracts";

export const ClaudeConfig = z.object({
  command: z.string().min(1).default("claude"),
  extraArgs: z.array(z.string()).default([]),
  /** ADR-0033: adapter-wide fallback when neither the hub nor the session names a mode. */
  permissionMode: z.string().min(1).optional(),
  permissionPrompts: z.enum(["hub", "off"]).default("hub"),
  /** P87 T87.3: maki erwartet `behavior` direkt in `control_response.response`. */
  controlResponse: z.enum(["nested", "direct"]).optional(),
  /** ADR-0032: context window of the models this instance runs (tokens),
   * configured — claude does not report it in band. */
  contextWindowTokens: z.number().int().positive().optional(),
  autoCompactAtPercent: z.number().int().min(1).max(99).optional(),
  /** ADR-0174: Claude Code bietet neueren Modellen seine Aufgaben-Werkzeuge nur mit diesem Schalter an (gemessen
   * an 2.1.330). Ohne sie kann eine Session keinen Plan melden. */
  planTools: z.boolean().default(true),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog —
   * schlägt die dokumentierten Aliase; ohne Config bleiben die Aliase. */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
  /** Where Claude Code keeps its transcripts (~/.claude by default) — the
   * continued run's history is imported from there into the hub's tail. */
  claudeDir: z.string().min(1).optional(),
});
export type ClaudeConfig = z.infer<typeof ClaudeConfig>;

/**
 * T1.5-10/ADR-0005: `SessionSpec.args`' own adapter-specific free-form
 * slot, validated here — no contract change needed. `skill` -> a
 * `/name` prefix in the prompt text (verified live: works in `-p` mode,
 * applies per-turn, so it's reapplied on every steer(prompt) too — see
 * `meta.skill` below). `agent` -> the `--agent <name>` CLI flag (verified
 * live: sets the whole session's persona) — deliberately only applied on
 * the INITIAL spawn, never re-added on a `--resume`, since ADR-0005 left
 * whether `--agent` still does anything on a resumed process explicitly
 * unverified.
 */
export const ClaudeSessionArgs = z
  .object({
    skill: z.string().min(1).optional(),
    agent: z.string().min(1).optional(),
    resumeSessionId: z.string().min(1).optional(),
    /** ADR-0040: continue the resumed session as a copy with its own id (`--fork-session`),
     * for a run that is still open in another harness. First turn only. */
    forkSession: z.boolean().optional(),
    /** ADR-0033: one of PERMISSION_MODES. */
    permissionMode: z.string().min(1).optional(),
    /** ADR-0158: Effort-Stufe der Session (`--effort`); die Form prüft der Hub-Vertrag, die Stufen je Modell der Katalog. */
    effort: z.string().regex(/^[a-z]{1,16}$/).optional(),
    /** ADR-0155 §3 (EPIC-P117 T117.10): das isolierte Ziel einer Zweitmeinung — streng, genau der Auftrag und die Quelle.
     * Der Start wird die gemessene Einmalform (`isolated.ts`), kein Streaming-Prozess. */
    secondOpinion: SecondOpinionArgs.optional(),
    /** ADR-0155 §2 (T117.5): intern — setzt nur der Hub auf dem Wieder-Öffnen-Weg der Einmalwahl (T117.4).
     * Gleiches Limit wie `refuseSteer` für die Modell-ID einer Einmalwahl: nach Trim nicht leer, höchstens
     * 200 Zeichen, keine Steuerzeichen. Nur zusammen mit `oneTurn` gültig (siehe one-turn.ts). */
    turnModel: z.string().refine(validTurnModelId, "ungültige Modell-ID").optional(),
    oneTurn: z.boolean().optional(),
  })
  .optional();

function validTurnModelId(model: string): boolean {
  if (!model.trim() || model.length > 200) return false;
  for (let i = 0; i < model.length; i++) {
    const code = model.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

/** ADR-0033: `claude --permission-mode` choices (2.1.288). */
export const PERMISSION_MODES = ["auto", "manual", "plan", "acceptEdits", "dontAsk", "bypassPermissions"] as const;

export interface SessionMeta {
  resumeSessionId?: string;
  /** ADR-0033: reapplied to every turn, changeable through `configure`. */
  permissionMode?: string | undefined;
  model?: string | undefined;
  /** ADR-0158: the effort level (`--effort`); undefined = the CLI default. */
  effort?: string | undefined;
  /** ADR-0040: the next turn forks the resumed session; cleared once it ran. */
  forkNext?: boolean | undefined;
  healthy: boolean;
  degraded: boolean;
  /** ADR-0155 §3 (T117.10): diese Session ist ein isolierter Auftrag — sie nimmt nichts weiter an. */
  isolatedReview?: { requestId: string };
  /** Reapplied to every prompt (initial and steer) — a skill choice is
   * fixed for the session's whole lifetime, not re-selectable per turn
   * (no SteerInput channel carries one; ADR-0005 deliberately didn't add
   * one). */
  skill?: string | undefined;
  /** ADR-0155 §2 (T117.5): nach dem Exit eines Prozesses ohne Eingabekanal der früheste Zeitpunkt
   * für den nächsten Spawn — vorher muss die Exit-Heuristik des Hubs abgelaufen sein (one-turn.ts). */
  nextSpawnAt?: number | undefined;
}

type ClaudeControl = { subtype: "set_model"; model: string | null } | { subtype: "set_permission_mode"; mode: string };

export interface LiveClaude {
  proc: WorkerProcess;
  /** ADR-0155 §2 (T117.5): der Einmal-Prozess — nimmt keine Eingabe an und endet mit seinem Zug. */
  oneTurn?: boolean;
  /** Der Einmal-Prozess hat sein `result` gemeldet; er wartet nur noch auf seinen Exit. */
  turnEnded?: boolean;
  control(request: ClaudeControl): Promise<Ack>;
}

/**
 * ADR-0018: flags with which claude runs every tool unasked. Die Einwilligung für „Alles erlauben“ (consent.ts,
 * BUG-0488) gehört nicht dazu: Sie setzt keinen Modus und nimmt keine Prüfung aus — live belegt an Claude Code
 * 2.1.353: der Modus bleibt, ein Werkzeug ohne Freigabe wird weiter nicht ausgeführt.
 */
export function bypassesPermissions(args: readonly string[]): boolean {
  const mode = args.indexOf("--permission-mode");
  return args.includes("--dangerously-skip-permissions") || (mode >= 0 && args[mode + 1] === "bypassPermissions");
}

/** Der gemeinsame Stand eines Claude-Adapters (aus `config`), den Laufzeit und Adapter teilen. */
export interface ClaudeCore {
  cfg: ClaudeConfig;
  procs: Map<string, LiveClaude>;
  sessions: Map<string, SessionMeta>;
  idleReported: WeakSet<WorkerProcess>;
}
