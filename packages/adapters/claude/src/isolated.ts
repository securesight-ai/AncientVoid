import type { AdapterContext } from "@ancientvoid/contracts";
import { classifyArgv } from "@ancientvoid/contracts";

/**
 * EPIC-P117 T117.10 / ADR-0155 §3 „Isolation“ — die gemessene Form der Zweitmeinung für den
 * Claude-Adapter. Live gemessen am 17.12.2026 (Claude Code 2.1.351): fünf Läufe lasen den Köder
 * nicht, legten keine Datei an, führten keinen Hook-Befehl aus und verbanden keinen MCP-Server —
 * der API-Auftrag trug null Werkzeugdefinitionen; die Anmeldung (OAuth) blieb. Kurzform in
 * docs/harness-matrix.md. Was die Messung nicht deckt, ist aus: Hooks installierter Plugins und
 * verwaltete Einstellungen (auf dem Messrechner nicht vorhanden). Deshalb bestätigt der Adapter die
 * Form aus dem, was der Lauf meldet — nie daraus, dass er die Schalter selbst übergeben hat.
 */

/** Genau die gemessenen Schalter — kein `cfg.extraArgs`, keine Freigabe-Brücke, kein `--add-dir`. */
const ISOLATED_REVIEW_ARGS: readonly string[] = [
  "--tools", "",
  "--setting-sources", "",
  "--strict-mcp-config",
  "--permission-mode", "dontAsk",
  "--disable-slash-commands",
  "--no-session-persistence",
];

/** Warum die Form im Lauf nicht belegt ist. */
type IsolationReason = "tools_present" | "mcp_present" | "hook_ran" | "plugin_installed" | "permission_mode";

export type IsolationVerdict = { confirmed: true } | { confirmed: false; reason: IsolationReason; tools?: number; mcpServers?: number };

/**
 * Der Einmalzug (gemessen als Lauf 6): der Prompt als Argument, dazu die gemessenen Schalter. Der
 * Prozess endet mit dem Zug — ein offener stdin-Kanal hält ihn nicht (die CLI wartet 3 s und
 * arbeitet dann). Die Prompt-als-stdin-Form bräuchte ein stdin-EOF, das der Worker-Vertrag nicht
 * kennt (ProcessRunner: Pipe; tmux: FIFO ohne EOF).
 */
export function buildIsolatedArgs(command: string, prompt: string, model: string | undefined, partial: boolean): string[] {
  return [
    command,
    "-p", prompt,
    "--output-format", "stream-json",
    "--verbose",
    ...(partial ? ["--include-partial-messages"] : []),
    ...(model ? ["--model", model] : []),
    ...ISOLATED_REVIEW_ARGS,
  ];
}

/** Die Form ist nur mit einem echten Programm belegt: eine `.cmd`-CLI liefe über eine Shell, der Prompt wäre Teil einer Befehlszeile. */
export function isolatedSpawnRefusal(command: string): string | null {
  return classifyArgv(command, [], process.platform, process.execPath).shell === true
    ? "claude: die isolierte Zweitmeinung ist mit einer .cmd-CLI nicht belegt (der Prompt wäre Teil einer Shell-Zeile) — Start abgelehnt."
    : null;
}

/**
 * Das Urteil über die Init-Zeile des Laufs. Belegt ist genau, was die Messung zeigte: keine
 * Werkzeuge, keine MCP-Server, Modus dontAsk, nur eingebaute Plugins (`path: "builtin"`) und kein
 * Hook gelaufen. Alles andere — auch eine Init-Zeile, die eines davon nicht meldet — ist nicht
 * belegt und wird mit Grund verneint (fail-closed).
 */
export function isolationVerdict(line: Record<string, unknown>, hooksRan: boolean): IsolationVerdict {
  if (hooksRan) return { confirmed: false, reason: "hook_ran" };
  const tools = Array.isArray(line.tools) ? line.tools.length : null;
  const servers = Array.isArray(line.mcp_servers) ? line.mcp_servers.length : null;
  if (tools === null || tools > 0) return { confirmed: false, reason: "tools_present", ...(tools !== null ? { tools } : {}) };
  if (servers === null || servers > 0) return { confirmed: false, reason: "mcp_present", ...(servers !== null ? { mcpServers: servers } : {}) };
  if (line.permissionMode !== "dontAsk") return { confirmed: false, reason: "permission_mode" };
  const plugins = line.plugins;
  if (!Array.isArray(plugins) || plugins.some((plugin) => (plugin as { path?: unknown } | null)?.path !== "builtin")) {
    return { confirmed: false, reason: "plugin_installed" };
  }
  return { confirmed: true };
}

/** Was `attach` über den isolierten Lauf wissen muss. */
export interface IsolatedRun {
  requestId: string;
}

/** Meldet die Bestätigung oder Verneinung — klein (K5), immer mit Grund bei einer Verneinung. */
export function isolatedReviewEvent(run: IsolatedRun, verdict: IsolationVerdict, ctx: Pick<AdapterContext, "emit">): void {
  ctx.emit({
    type: "system",
    summary: verdict.confirmed ? "claude: isolierte Zweitmeinung bestätigt" : `claude: isolierte Zweitmeinung nicht belegt — ${verdict.reason}`,
    payload: { kind: "claude.isolated_review", requestId: run.requestId, ...verdict },
  });
}
