/**
 * EPIC-P114 T114.8 — wiederkehrende Befehlsfolgen aus Sitzungen (EPIC-P72 T72.6/T72.8, ADR-0100).
 * Rein, ohne Modellaufruf und ohne node:*: dieselbe Stelle für den Hub (Skill-Vorschläge je Projekt)
 * und für `scripts/skill-runs.mjs`. Schwelle: mindestens drei Treffer in zwei Sessions.
 */

/** Ein Ereignis, soweit die Erkennung es braucht; `NormalizedEvent` erfüllt die Form. */
export interface SequenceEvent {
  seq: number;
  ts?: string;
  type: string;
  payload: unknown;
}

interface ShellCommand {
  seq: number;
  /** Zeit des Aufrufs; fehlt, wenn die Quelle keine Zeit trägt. */
  ts?: string | null;
  /** Der Befehl, wie ihn der Adapter gemeldet hat. Vor jeder Anzeige schwärzen. */
  cmd: string;
  error: string | null;
  exit: number | null;
}

export interface CommandRun {
  sessionId: string;
  adapter: string | null;
  project: string | null;
  commands: ShellCommand[];
  /** Kosten der Session in Dollar, soweit gemeldet; sie geben der Sortierung ihr Gewicht. */
  cost?: { usd: number };
  /** Was die Erkennung nicht lesen konnte — für den Bericht, nie still. */
  unparsed: { shellWithoutCommand: number; unknownShape: number };
}

export interface SequenceCandidate {
  /** Die Folge als Signatur: Einzelschritte durch „ ; “, die Fehlerklasse durch „#“ getrennt. */
  gram: string;
  hits: number;
  sessions: string[];
  /** Zeit des jüngsten Aufrufs der Folge; null, wenn die Quelle keine Zeiten trägt. */
  lastSeenAt: string | null;
  /** Treffer mal mittlere Kosten der Sessions; ohne Kosten zählt nur die Trefferzahl. */
  score: number;
  /** Namensvorschlag für ein Skript, aus dem ersten Schritt der Folge. */
  suggestion: string;
}

/** Shell-Namen-Tabelle (EPIC-P72 T72.6): diese Namen gelten in jeder Schreibweise als Shell-Werkzeug. */
const SHELL_TOOLS = new Set(["bash", "shell", "sh", "exec", "exec_command"]);
/** Von diesen liest die Erkennung den Befehl aus `input.command`; die übrigen Formen zählt sie nur. */
const SHELL_WITH_COMMAND = new Set(["bash", "shell"]);
/** Ablehnung und Blockade: Präfix-Klassen auf der ersten Zeile des Ergebnisses. */
const EXIT_RE = /\bexit(?:ed)?\s+(?:with\s+)?code:?\s+(\d+)\b/i;
const PREFIX_CLASSES: readonly [RegExp, string][] = [
  [/^permission\b.*\bdenied\b/i, "permission-denied"],
  [/^blocked:/i, "blocked"],
  [/^keine freigabe innerhalb/i, "approval-timeout"],
];
/** Lesebefehle zählen nicht als Schritt einer Folge. */
const READ_CMDS = [/^ls\b/, /^cat\b/, /^sed -n\b/, /^grep\b/, /^git status\b/, /^git log\b/, /^git diff\b/];

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Der Werkzeugname eines Aufrufs: `name` (Claude, pi) oder `tool` (opencode-Normalisierer). */
export function toolName(payload: unknown): string | null {
  const data = record(payload);
  if (typeof data?.name === "string") return data.name;
  if (typeof data?.tool === "string") return data.tool;
  return null;
}

/** Nur die erste Zeile gegen die belegten Exit-Formate; nur die Zahl wird übernommen. */
export function classifyResult(firstLineText: unknown, isError: boolean | undefined): { error: string | null; exit: number | null } {
  const line = String(firstLineText ?? "").split("\n", 1)[0] ?? "";
  const exitMatch = line.match(EXIT_RE);
  if (exitMatch) {
    const exit = Number(exitMatch[1]);
    return { error: exit === 0 ? null : "exit-nonzero", exit };
  }
  for (const [re, cls] of PREFIX_CLASSES) if (re.test(line)) return { error: cls, exit: null };
  if (isError) return { error: "error", exit: null };
  return { error: null, exit: null };
}

/** Die Shell-Aufrufe einer Session mit ihrem Ergebnis, nach Folgenummer geordnet. */
export function commandRun(events: readonly SequenceEvent[], sessionId: string): CommandRun {
  const run: CommandRun = { sessionId, adapter: null, project: null, commands: [], unparsed: { shellWithoutCommand: 0, unknownShape: 0 } };
  const resultsByCall = new Map<unknown, { text: unknown; isError: boolean }>();
  const pending: { seq: number; ts: string | null; cmd: string; callId: unknown }[] = [];
  for (const event of events) {
    const payload = record(event.payload);
    if (payload?.kind === "session.created") {
      run.adapter = typeof payload.adapter === "string" ? payload.adapter : null;
      run.project = typeof payload.project === "string" ? payload.project : null;
    } else if (event.type === "tool_use" && payload) {
      const name = toolName(payload);
      if (name && SHELL_WITH_COMMAND.has(name.toLowerCase())) {
        const cmd = record(payload.input)?.command;
        if (typeof cmd === "string" && cmd.trim()) pending.push({ seq: event.seq, ts: event.ts ?? null, cmd, callId: payload.id ?? null });
        else run.unparsed.shellWithoutCommand += 1;
      } else if (name && SHELL_TOOLS.has(name.toLowerCase())) {
        run.unparsed.unknownShape += 1;
      }
    } else if (event.type === "tool_result" && payload?.toolUseId) {
      resultsByCall.set(payload.toolUseId, { text: payload.content ?? payload.output ?? payload.error, isError: Boolean(payload.isError) });
    }
  }
  run.commands = pending.sort((a, b) => a.seq - b.seq).map((call) => {
    const found = call.callId ? resultsByCall.get(call.callId) : undefined;
    return { seq: call.seq, ts: call.ts, cmd: call.cmd, ...classifyResult(found?.text, found?.isError) };
  });
  return run;
}

/** Pfade, UUIDs, Zahlen und Strings in Anführungszeichen werden Platzhalter; Pipes und `&&` trennen Einzelschritte. */
export function normalizeCommand(cmd: string): string {
  return String(cmd)
    .split(/\s*(?:\|\||&&|\|)\s*/)
    .filter((part) => part.trim())
    .map((part) =>
      part
        .replace(/(["'])(?:[^"'\\]|\\.)*\1/g, "<str>")
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
        .replace(/\b[\w.@-]+(?:\/[\w.@-]+)+\b/g, "<path>")
        .replace(/(?:\/|\.\/|~\/)[\w./@-]+/g, "<path>")
        .replace(/\b\d+\b/g, "<n>")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .join(" | ");
}

function stepParts(cmd: string, error: string | null): { text: string; cls: string }[] {
  const cls = error ?? "ok";
  const parts = String(cmd).split(/\s*(?:\|\||&&|\|)\s*/).filter((part) => part.trim());
  return (parts.length ? parts : [String(cmd).trim()]).map((part) => ({ text: normalizeCommand(part), cls }));
}

/** Pipes und `&&` zerlegt: jeder Einzelschritt ist ein Signatur-Element der Folge. */
export function signatureParts(cmd: string, error: string | null): string[] {
  return stepParts(cmd, error).map((step) => `${step.text}#${step.cls}`);
}

export function signature(cmd: string, error: string | null): string {
  return `${normalizeCommand(cmd)}#${error ?? "ok"}`;
}

/** Die Folge zum Lesen: Einzelschritte ohne Fehlerklasse. */
export function sequenceSteps(gram: string): string[] {
  return gram.split(" ; ").map((step) => step.slice(0, step.lastIndexOf("#")));
}

/** Bestimmt ein Skriptname aus dem ersten Schritt der Folge. */
export function suggestScriptName(gram: string): string {
  const words = gram
    .split(" ; ")[0]!
    .replace(/#\S+/g, "")
    .replace(/[#<>()]/g, "")
    .replace(/&{1,2}/g, " ")
    .split(/[\s./-]+/)
    .filter((word) => word && !/^\d+$/.test(word));
  const slug = words
    .slice(0, 2)
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  return `scripts/${slug || "run"}.mjs`;
}

/** Folgen ab `minHits` Aufrufen in `minSessions` verschiedenen Sessions, nach Treffern mal Kosten sortiert. */
export function mineSequences(runs: readonly CommandRun[], { minHits = 3, minSessions = 2 }: { minHits?: number; minSessions?: number } = {}): SequenceCandidate[] {
  const costBySession = new Map(runs.map((run) => [run.sessionId, run.cost?.usd ?? 0]));
  const counts = new Map<string, { sessions: Set<string>; hits: number; lastSeenAt: string | null }>();
  for (const run of runs) {
    const steps = run.commands.flatMap((call) =>
      stepParts(call.cmd, call.error)
        .filter((step) => !READ_CMDS.some((re) => re.test(step.text)))
        .map((step) => ({ sig: `${step.text}#${step.cls}`, ts: call.ts ?? null })),
    );
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i + n <= steps.length; i++) {
        const window = steps.slice(i, i + n);
        const gram = window.map((step) => step.sig).join(" ; ");
        const count = counts.get(gram) ?? { sessions: new Set<string>(), hits: 0, lastSeenAt: null };
        count.sessions.add(run.sessionId);
        count.hits += 1;
        const last = window[window.length - 1]!.ts;
        if (last && (!count.lastSeenAt || last > count.lastSeenAt)) count.lastSeenAt = last;
        counts.set(gram, count);
      }
    }
  }
  return [...counts]
    .filter(([, count]) => count.hits >= minHits && count.sessions.size >= minSessions)
    .map(([gram, count]) => {
      const sessions = [...count.sessions].sort();
      const cost = sessions.reduce((sum, id) => sum + (costBySession.get(id) ?? 0), 0) / sessions.length;
      return { gram, hits: count.hits, sessions, lastSeenAt: count.lastSeenAt, score: Math.round(count.hits * cost * 1e6) / 1e6, suggestion: suggestScriptName(gram) };
    })
    .sort((a, b) => b.score - a.score || b.hits - a.hits || (a.gram < b.gram ? -1 : 1));
}
