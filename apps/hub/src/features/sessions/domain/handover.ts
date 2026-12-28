import { assistantMessages, createPlanState, foldPlan, type NormalizedEvent, type SessionRecord } from "@ancientvoid/contracts";
import { planText } from "./session-plan.ts";

/** K5: the prompt travels as a user event — it must stay under the 4 KB payload limit. */
export const HANDOVER_PROMPT_MAX = 3500;

export interface HandoverContext {
  source?: Pick<SessionRecord, "id" | "workspaceMode" | "worktreeSha" | "project">;
  adapter: string;
  model: string | null;
  /** The provider.error that stopped the run, when there is one. */
  reason?: { title: string; detail: string } | undefined;
  /** BUG-0416: der erste Prompt der Wurzel einer Übergabekette; der Text der Quelle ist selbst nur ein Übergabetext. */
  origin?: HandoverOrigin | undefined;
}

export interface HandoverOrigin {
  sessionId: string;
  /** Voller Text, wenn er sich lesen ließ. */
  text: string | null;
  /** Blob-Hash des Prompt-Ereignisses, wenn der Text ausgelagert ist. */
  blobHash: string | null;
}

const SECRETS: RegExp[] = [
  /\b(?:sk|pk|ghp|gho|glpat|xox[abp])[-_][A-Za-z0-9_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b[A-Fa-f0-9]{40,}\b/g,
  /\b(api[_-]?key|token|secret|password|passwort)(\s*[=:]\s*)\S{8,}/gi,
];

/** Nothing that looks like a key leaves this hub inside a handover text. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const re of SECRETS) out = out.replace(re, (m, name, sep) => (typeof name === "string" && typeof sep === "string" ? `${name}${sep}[entfernt]` : "[entfernt]"));
  return out;
}

const clip = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Ein Prompt-Ereignis; ausgelagerte (Blob) tragen kein `kind`, nur den JSON-Anfang in `preview`. */
export const isPromptEvent = (e: NormalizedEvent): boolean => {
  if (e.type !== "user") return false;
  const p = e.payload as { kind?: unknown; preview?: unknown };
  return p.kind === "session.prompt" || (e.blobRef != null && typeof p.preview === "string" && p.preview.startsWith('{"kind":"session.prompt"'));
};

const textOf = (e: NormalizedEvent): string => {
  const t = (e.payload as { text?: unknown }).text;
  return typeof t === "string" && t ? t : e.summary;
};

/**
 * ADR-0133: ein Dark-Lauf wird vollständig übergeben — Auftrag, Kriterien,
 * Branch, PR und der Halt, an dem er steht. Alles aus seinen `loop.*`-Ereignissen.
 */
function darkRun(sorted: readonly NormalizedEvent[]): { lines: string[]; branch: string | null; workDir: string | null } | null {
  const loop = sorted.flatMap((e) => (e.type === "system" ? [{ seq: e.seq, p: e.payload as Record<string, unknown> }] : [])).filter((e) => e.p.mode === "dark" && typeof e.p.kind === "string");
  if (loop.length === 0) return null;
  const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
  const latest = (pick: (p: Record<string, unknown>) => unknown) => loop.findLast((e) => pick(e.p) !== undefined && pick(e.p) !== null);
  const field = (key: string, kind?: string): string | null => text(latest((p) => (!kind || p.kind === kind ? p[key] : undefined))?.p[key]);
  const criteria = latest((p) => (Array.isArray(p.criteria) ? p.criteria : undefined))?.p.criteria as unknown[] | undefined;
  const end = loop.findLast((e) => e.p.kind === "loop.notify");
  const resumed = loop.findLast((e) => e.p.kind === "loop.command" && e.p.command === "resume");
  const halted = end && end.seq > (resumed?.seq ?? 0) && end.p.status === "blocked" ? end.p : null;
  const branch = field("branch");
  const requirement = field("requirement");
  const prUrl = field("prUrl");
  // ADR-0141: der Lauf arbeitete in seinem eigenen Worktree — dort liegt der Branch ausgecheckt.
  const workDir = field("workDir");
  return {
    branch,
    workDir,
    lines: [
      "",
      `Dark-Lauf am Ziel ${field("epic") ?? "?"} (ohne Menschen, Merge sonst nur durch den Hub) — ${halted ? `angehalten am Gate ${text(halted.gate) ?? "?"}` : "unterbrochen"}.`,
      ...(halted ? [clip(text(halted.reason) ?? "", 300)] : []),
      ...(requirement ? [`Anforderung: ${clip(requirement, 600)}`] : []),
      ...(criteria?.length ? [`Abnahmekriterien: ${clip(criteria.join(", "), 200)}`] : []),
      ...(branch ? [`Branch: ${branch}`] : []),
      ...(workDir ? [`Worktree: ${workDir} (der Branch liegt dort ausgecheckt)`] : []),
      ...(prUrl ? [`Pull Request: ${prUrl}`] : []),
    ],
  };
}

const ORIGIN_MARK = "\u0001ORIGIN";

/** Wo der volle, ungekürzte Auftrag liegt: in der Wurzel-Session, über die vorhandene Blob-Route. */
function originLines(origin: HandoverOrigin | undefined, sourceId: string | undefined): string[] {
  if (!origin) return [];
  const lines: string[] = [];
  if (origin.sessionId !== sourceId) lines.push(`Ursprungs-Session: ${origin.sessionId}`);
  if (origin.blobHash) lines.push(`Voller Auftrag: GET /api/sessions/${origin.sessionId}/blobs/${origin.blobHash} (JSON, Feld text)`);
  return lines;
}

/** Herkunft aus dem Session-Record. Der Arbeitsort des Ziels wird erst bei create bestimmt. */
function sourceLines(source: HandoverContext["source"]): string[] {
  if (!source) return [];
  const { id, workspaceMode, worktreeSha, project } = source;
  const lines = [`Quell-Session: ${id}`, `Projekt: ${clip(project, 240)}`];
  if (workspaceMode === "worktree") {
    lines.push(`Worktree-ID: ${id}`);
    if (worktreeSha) lines.push(`Basis: ${worktreeSha.slice(0, 12)} (beim Start)`);
  } else {
    lines.push(`Arbeitsort der Quelle: ${workspaceMode === "direct" ? "Projekt direkt" : "unbekannt"}`);
  }
  lines.push("Lokale Änderungen werden nicht automatisch kopiert. Prüfe Arbeitsort und Branch der Quelle vor der Übernahme.");
  return lines;
}

/**
 * EPIC-P21 T21.2: what the next provider needs to carry on — the task, where it stood, what ran.
 * Derived from the event stream only; the working directory holds the actual changes.
 */
export function buildHandoverPrompt(events: readonly NormalizedEvent[], ctx: HandoverContext): string {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  const prompts = sorted.filter(isPromptEvent);
  const task = prompts[0];
  const lastPrompt = prompts.length > 1 ? prompts.at(-1) : undefined;
  // BUG-0471: Antworten sind Nachrichten — der ACP-Adapter meldet eine in Abschnitten.
  const { plan, checkpoint } = foldPlan(createPlanState(ctx.source?.id ?? ""), sorted);
  const planLines = plan ? planText(plan) : [];
  // Mit Plan reicht die letzte Antwort: was offen ist, sagt er genauer, und der Text bleibt unter K5.
  const answers = assistantMessages(sorted).filter((e) => e.type === "assistant").slice(planLines.length > 0 ? -1 : -3);
  const tools = new Map<string, number>();
  for (const e of sorted) {
    if (e.type !== "tool_use") continue;
    const name = String((e.payload as { name?: unknown }).name ?? e.summary.split("(")[0] ?? "Werkzeug");
    tools.set(name, (tools.get(name) ?? 0) + 1);
  }
  const dark = darkRun(sorted);
  const lines = [
    `Übergabe: Diese Arbeit lief bisher mit ${ctx.adapter}${ctx.model ? ` (${ctx.model})` : ""} und wird bei dir fortgesetzt.`,
    ...(ctx.reason ? [`Grund: ${ctx.reason.title}. ${clip(ctx.reason.detail, 200)}`] : []),
    "",
    "Ursprünglicher Auftrag:",
    ctx.origin?.text ? clip(ctx.origin.text, 1000) : task ? clip(textOf(task), 1000) : "(nicht im Verlauf)",
    ORIGIN_MARK,
    ...sourceLines(ctx.source),
    ...(dark?.lines ?? []),
    ...(planLines.length > 0 ? ["", ...planLines] : []),
    ...(checkpoint?.note ? ["", `Letzter Checkpoint: ${clip(checkpoint.note, 300)}`] : []),
    ...(lastPrompt ? ["", "Letzte Eingabe:", clip(textOf(lastPrompt), 600)] : []),
    ...(answers.length > 0 ? ["", "Zuletzt gesagt:", ...answers.map((e) => `- ${clip(textOf(e), 300)}`)] : []),
    ...(tools.size > 0 ? ["", `Werkzeuge bisher: ${[...tools].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, c]) => `${n} ×${c}`).join(", ")}`] : []),
    "",
    dark?.workDir
      ? `Wechsle in den Worktree (\`cd ${dark.workDir}\`; dort ist ${dark.branch} ausgecheckt — ein zweiter Checkout desselben Branches scheitert), prüfe \`git status\` und \`git log\`, wiederhole nichts Erledigtes und führe die Arbeit zu Ende. Merge nur mit ausdrücklichem Auftrag.`
      : dark?.branch
      ? `Wechsle auf den Branch (\`git switch ${dark.branch}\`; ist er anderswo ausgecheckt, arbeite dort), prüfe \`git status\` und \`git log\`, wiederhole nichts Erledigtes und führe die Arbeit zu Ende. Merge nur mit ausdrücklichem Auftrag.`
      : "Prüfe den Stand mit `git status` und `git diff`, bevor du fortsetzt. Fehlen Änderungen, kläre die Übernahme aus der Quelle.",
  ];
  // Der Blob-Hash ist kein Geheimnis, sähe für redactSecrets aber so aus: die Verweiszeilen kommen danach hinein.
  const refs = originLines(ctx.origin, ctx.source?.id);
  const text = redactSecrets(lines.join("\n")).replace(refs.length > 0 ? ORIGIN_MARK : `${ORIGIN_MARK}\n`, refs.join("\n"));
  return text.length > HANDOVER_PROMPT_MAX ? `${text.slice(0, HANDOVER_PROMPT_MAX - 1)}…` : text;
}
