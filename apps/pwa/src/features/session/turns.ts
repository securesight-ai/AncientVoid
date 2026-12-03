import type { NormalizedEvent } from "../../shared/ws.ts";
import type { ArtifactRef } from "@ancientvoid/contracts";
import { isEmptyThinking, showInChat, toolIdOf } from "./event-filter.ts";

/**
 * EPIC-P43 T43.4 (Epic §3.5): der Chat in Zügen. Eine reine Funktion über den Ereignisstrom:
 * Nutzernachricht → Arbeit (Werkzeugaufrufe als Schritte mit Verb, Ziel, Ergebnis-Kurzform) → Antwort.
 *
 * - Text des Agenten **vor** dem ersten Schritt und **nach** dem letzten steht offen im Chat; Text
 *   zwischen Schritten gehört zur Arbeit und faltet mit ihr.
 * - Systemereignisse erscheinen nicht (wie bisher: `showInChat`); sie bleiben vollständig im Verlauf.
 * - Unbekannte Ereignistypen werden gezählt und als eine Zeile gezeigt (fail loud), nie verschluckt.
 * - Nichts hier ist Zustand: auf/zu entscheidet die Ansicht (Gerätezustand, K7).
 */
type StepState = "running" | "ok" | "error" | "open";

export interface Step {
  key: number;
  use: NormalizedEvent | null;
  result: NormalizedEvent | null;
  /** „Liest“, „Bearbeitet“, „Führt aus“ … oder der Werkzeugname, wenn er unbekannt ist. */
  verb: string;
  kind: StepKind;
  target: string;
  state: StepState;
  /** Erste Zeile des Ergebnisses bzw. des Fehlers, gekürzt. */
  short: string;
}

type StepKind = "read" | "edit" | "run" | "search" | "fetch" | "plan" | "delegate" | "other";

type WorkEntry = { kind: "step"; step: Step } | { kind: "note"; event: NormalizedEvent };

export interface Work {
  kind: "work";
  key: string;
  entries: WorkEntry[];
  /** Läuft noch: der Zug ist nicht beendet und die Session arbeitet. */
  running: boolean;
  startTs: string;
  endTs: string;
}

/**
 * EPIC-P92: Die Ergebnisse eines Zugs (`session.artifacts`), eine Zeile unter der Antwort —
 * außerhalb der Arbeit, damit sie die Faltung überleben. `session.artifact_saved` rüstet
 * einen Verweis auf den dauerhaften Snapshot nach.
 */
export interface ArtifactsItem {
  kind: "artifacts";
  key: string;
  seq: number;
  ts: string;
  refs: ArtifactRef[];
  omitted: number;
  reason: string | null;
  /** EPIC-P92: Pfad → Grund, warum die automatische Sicherung unterblieb (z. B. Schlüsseldatei). */
  saveErrors: Record<string, string>;
}

/**
 * BUG-0342: die Kontext- und Verdichtungs-Meldungen eines Zugs werden zu EINER
 * Sammelzeile zusammengezogen. Einzeln standen sie nach der Antwort im Chat, und
 * weil sie den Puffer der offenen Agententexte ins Arbeits-Block zurueckwarfen,
 * versank die Antwort im zugeklappten „Arbeit“-Block — uebrig blieb als letzter
 * sichtbarer Satz: „pi: Kontext verdichtet“. Der Leser hielt das fuer die Antwort.
 */
export interface KontextItem {
  kind: "kontext";
  key: string;
  seq: number;
  text: string;
}

export type ChatItem =
  | { kind: "event"; event: NormalizedEvent }
  | Work
  | ArtifactsItem
  | KontextItem
  | { kind: "unknown"; key: string; count: number; firstSeq: number };

/** Zeitstempel eines Chat-Eintrags — für den Tages-Trenner (Sammelzeile ohne Zeit: undefined). */
export function itemTs(item: ChatItem): string | undefined {
  if (item.kind === "event") return item.event.ts;
  if (item.kind === "work") return item.startTs;
  if (item.kind === "artifacts") return item.ts;
  return undefined;
}

const str = (v: unknown, max = 4096): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

/** Verweise aus dem Ereignis — nur wohlgeformte; ein kaputtes Ereignis zählt als unbekannt (fail loud). */
function artifactsOf(e: NormalizedEvent): ArtifactsItem | null {
  const p = e.payload as { artifacts?: unknown; omitted?: unknown; reason?: unknown };
  if (!Array.isArray(p.artifacts)) return null;
  const refs: ArtifactRef[] = [];
  for (const raw of p.artifacts) {
    const r = raw as Record<string, unknown>;
    const path = str(r.path);
    const name = str(r.name, 255) ?? path?.split("/").pop() ?? null;
    const origin = r.origin === "written" || r.origin === "found" || r.origin === "named" ? r.origin : null;
    if (!path || path.startsWith("/") || path.split("/").includes("..") || !name || !origin) return null;
    const family = r.family === "text" || r.family === "image" || r.family === "pdf" || r.family === "audio" || r.family === "video" || r.family === "binary" ? r.family : null;
    const attachmentId = typeof r.attachmentId === "string" && /^[a-f0-9]{64}$/.test(r.attachmentId) ? r.attachmentId : undefined;
    refs.push({
      name,
      path,
      mimeType: str(r.mimeType, 255) ?? "application/octet-stream",
      bytes: typeof r.bytes === "number" && r.bytes >= 0 ? r.bytes : 0,
      family,
      origin,
      hash: typeof r.hash === "string" && /^[a-f0-9]{64}$/.test(r.hash) ? r.hash : null,
      ...(attachmentId ? { attachmentId } : {}),
    });
  }
  return {
    kind: "artifacts",
    key: `artifacts-${e.seq}`,
    seq: e.seq,
    ts: e.ts,
    refs,
    omitted: typeof p.omitted === "number" && p.omitted >= 0 ? Math.floor(p.omitted) : 0,
    reason: str(p.reason, 200),
    saveErrors: {},
  };
}

/** Die automatische Sicherung eines Benannten ist gescheitert — der Grund gehört an die Karte. */
function markSaveFailed(items: ChatItem[], e: NormalizedEvent): void {
  const p = e.payload as { path?: unknown; detail?: unknown };
  const path = str(p.path);
  if (!path) return;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind !== "artifacts") continue;
    if (item.refs.some((r) => r.path === path)) {
      items[i] = { ...item, saveErrors: { ...item.saveErrors, [path]: str(p.detail, 200) ?? String((p as { reason?: unknown }).reason ?? "unbekannt") } };
      return;
    }
  }
}

/** Der Snapshot ist da: der letzte Verweis dieses Pfads trägt jetzt die Anhang-Id. */
function markSaved(items: ChatItem[], e: NormalizedEvent): void {
  const p = e.payload as { path?: unknown; attachmentId?: unknown };
  const path = str(p.path);
  const attachmentId = str(p.attachmentId, 64);
  if (!path || !attachmentId) return;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind !== "artifacts") continue;
    const at = item.refs.findIndex((r) => r.path === path);
    if (at < 0) continue;
    items[i] = { ...item, refs: item.refs.map((r, k) => (k === at ? { ...r, attachmentId } : r)) };
    return;
  }
}


const KNOWN_TYPES: ReadonlySet<string> = new Set(["user", "assistant", "thinking", "tool_use", "tool_result", "gate", "error", "system"]);

/**
 * Systemzeilen, die der Chat zeigt: nur, was der Mensch wissen muss (Anbieterfehler, abgeschnittene
 * Antwort, nicht zugestellte Nachricht, Warteschlange, Skill-Kette). „OpenCode denkt…“ und die
 * Modellmeldung entfallen — das sagen der laufende Schritt und die Statuszeile.
 */
const QUIET_SYSTEM: ReadonlySet<unknown> = new Set(["opencode.step_start", "opencode.model", "acp.model"]);

function inChat(e: NormalizedEvent): boolean {
  return showInChat(e) && !(e.type === "system" && QUIET_SYSTEM.has(e.payload.kind));
}

/** Messwerte und Verdichtungs-Meldungen: die zeigen, wie voll der Kontext ist — nie ein Ergebnis. */
const KONTEXT_KINDEN = new Set<string>([
  "pi.usage",
  "pi.context",
  "pi.early_compaction",
  "pi.compaction_start",
  "pi.compaction_end",
  "pi.auto_compaction_start",
  "pi.auto_compaction_end",
  "acp.compaction_start",
  "acp.compaction_end",
  "claude.compaction_start",
  "claude.compaction_end",
  "codex.compaction_start",
  "codex.compaction_end",
]);

function istKontextMeldung(e: NormalizedEvent): boolean {
  return e.type === "system" && KONTEXT_KINDEN.has(String(e.payload.kind));
}

const tausender = (v: unknown): string | null =>
  typeof v === "number" && v > 0 ? `${Math.round(v / 1000)} K` : null;

/** Eine Zeile aus der Meldungsfolge — nur wenn wirklich verdichtet wurde. Reine
 * Messwerte bleiben weg, die stehen schon in der Kontextleiste oben. */
function kontextNotiz(meldungen: readonly NormalizedEvent[]): { text: string; seq: number } | null {
  let verdichtet = false;
  let fenster: string | null = null;
  let vorher: string | null = null;
  let nachher: string | null = null;
  let knick = false;
  let seq = 0;
  for (const e of meldungen) {
    const p = e.payload as { kind?: unknown; contextInputTokens?: unknown; contextWindowTokens?: unknown };
    seq = e.seq;
    if (String(p.kind ?? "").includes("compaction")) verdichtet = true;
    if (String(p.kind ?? "").endsWith("compaction_start")) knick = true;
    fenster ??= tausender(p.contextWindowTokens);
    const wert = tausender(p.contextInputTokens);
    if (!wert) continue;
    if (knick) nachher ??= wert;
    else vorher ??= wert;
  }
  if (!verdichtet) return null;
  const teile = ["Kontext verdichtet"];
  if (vorher && nachher) teile.push(`${vorher} → ${nachher}`);
  if (fenster) teile.push(`Fenster ${fenster}`);
  return { text: teile.join(" · "), seq };
}

function isTurnStart(e: NormalizedEvent): boolean {
  const kind = e.payload.kind;
  return e.type === "user" || kind === "session.prompt" || kind === "session.resumed";
}

function isTurnEnd(e: NormalizedEvent): boolean {
  return e.payload.kind === "session.turn_end";
}

/** Text des Agenten, der zur Arbeit gehören kann (Zwischentext, Denken). */
function isAgentText(e: NormalizedEvent): boolean {
  return (e.type === "assistant" || e.type === "thinking") && !isEmptyThinking(e);
}

function unknownItem(items: ChatItem[], e: NormalizedEvent): void {
  const last = items.at(-1);
  if (last?.kind === "unknown") last.count += 1;
  else items.push({ kind: "unknown", key: `unknown-${e.seq}`, count: 1, firstSeq: e.seq });
}

export function turnsOf(events: readonly NormalizedEvent[], live: boolean): ChatItem[] {
  const items: ChatItem[] = [];
  let work: Work | null = null;
  // Agententext nach dem letzten Schritt: Zwischentext, falls noch ein Schritt kommt, sonst Antwort.
  let pending: NormalizedEvent[] = [];
  const byTool = new Map<string, Step>();
  // Kontextmeldungen des laufenden Zugs — sie werden am Zugende zu einer Zeile.
  let kontextMeldungen: NormalizedEvent[] = [];

  const flushKontext = () => {
    const notiz = kontextNotiz(kontextMeldungen);
    kontextMeldungen = [];
    if (notiz) items.push({ kind: "kontext", key: `kontext-${notiz.seq}`, seq: notiz.seq, text: notiz.text });
  };

  const flushAsAnswer = () => {
    for (const e of pending) items.push({ kind: "event", event: e });
    pending = [];
    flushKontext();
  };
  const closeTurn = (ended: NormalizedEvent | null) => {
    if (work) {
      work.running = false;
      if (ended) work.endTs = ended.ts;
      for (const entry of work.entries) if (entry.kind === "step" && entry.step.state === "running") entry.step.state = "open";
    }
    flushAsAnswer();
    work = null;
    byTool.clear();
  };

  for (const e of events) {
    if (!KNOWN_TYPES.has(e.type)) {
      unknownItem(items, e);
      continue;
    }
    // Vor aller Antwort-Mechanik: eine Kontextmeldung darf niemals der Grund sein,
    // dass ein offener Agententext (die Antwort!) in den Arbeits-Block faellt.
    if (istKontextMeldung(e)) {
      kontextMeldungen.push(e);
      continue;
    }
    if (e.type === "system" && e.payload.kind === "session.artifacts") {
      const item = artifactsOf(e);
      if (item) items.push(item);
      else unknownItem(items, e);
      continue;
    }
    if (e.type === "system" && e.payload.kind === "session.artifact_saved") {
      markSaved(items, e);
      continue;
    }
    if (e.type === "system" && e.payload.kind === "session.artifact_save_failed") {
      markSaveFailed(items, e);
      continue;
    }
    if (isTurnStart(e)) {
      closeTurn(null);
      if (inChat(e)) items.push({ kind: "event", event: e });
      continue;
    }
    if (isTurnEnd(e)) {
      closeTurn(e);
      continue;
    }
    if (e.type === "tool_use" || e.type === "tool_result") {
      if (!work) {
        work = { kind: "work", key: `work-${e.seq}`, entries: [], running: true, startTs: e.ts, endTs: e.ts };
        // Text vor dem ersten Schritt steht offen davor.
        flushAsAnswer();
        items.push(work);
      } else {
        for (const note of pending) work.entries.push({ kind: "note", event: note });
        pending = [];
      }
      work.endTs = e.ts;
      const id = toolIdOf(e);
      if (e.type === "tool_use") {
        const step = describe(e, null);
        if (id) byTool.set(id, step);
        work.entries.push({ kind: "step", step });
      } else {
        const step = id ? byTool.get(id) : undefined;
        if (step) settle(step, e);
        else work.entries.push({ kind: "step", step: describe(null, e) });
      }
      continue;
    }
    if (isAgentText(e)) {
      if (work) {
        pending.push(e);
        work.endTs = e.ts;
      } else items.push({ kind: "event", event: e });
      continue;
    }
    // Fehler und die wenigen Systemzeilen, die der Chat schon heute zeigt, stehen offen.
    if (e.type === "error" || inChat(e)) {
      if (work) {
        for (const note of pending) work.entries.push({ kind: "note", event: note });
        pending = [];
      }
      items.push({ kind: "event", event: e });
    }
  }
  // Stromende: läuft die Session noch, bleibt die Arbeit offen und der Text darin.
  if (work !== null) {
    const current = work as Work;
    if (live) {
      for (const note of pending) current.entries.push({ kind: "note", event: note });
      pending = [];
    } else closeTurn(null);
  }
  flushAsAnswer();
  return items;
}

/** Die Schritte einer Arbeit. */
export function stepsOf(work: Work): Step[] {
  return work.entries.flatMap((entry) => (entry.kind === "step" ? [entry.step] : []));
}

const KIND_RULES: readonly [RegExp, StepKind, string][] = [
  [/^(bash|shell|exec|exec_command|run|run_command|command|terminal|local_shell)$/i, "run", "Führt aus"],
  [/^(read|view|cat|open|read_file|readfile|notebookread|view_image)$/i, "read", "Liest"],
  [/^(write|create|create_file|write_file)$/i, "edit", "Schreibt"],
  [/^(edit|multiedit|str_replace|str_replace_editor|apply_patch|patch|replace|notebookedit|update_file)$/i, "edit", "Bearbeitet"],
  [/^(grep|glob|search|find|list|ls|list_dir|codebase_search|file_search|rg)$/i, "search", "Sucht"],
  [/^(webfetch|fetch|web_fetch|websearch|web_search|http)$/i, "fetch", "Ruft ab"],
  [/^(todo[_-]?write|todo[_-]?update|update[_-]?todos?|update_plan|plan)$/i, "plan", "Plant"],
  [/^(task|agent|subagent|delegate|spawn_?agent|send_?input|send_?message|followup_?task|resume_?agent|close_?agent|interrupt_?agent|list_?agents)$/i, "delegate", "Beauftragt"],
];

// EPIC-P85 T85.4: geteilter Resolver — die Visualizer-Registry entscheidet über
// denselben Namen, den die Züge zeigen, nicht über eine zweite Namensschnur.
export function toolName(use: NormalizedEvent): string {
  const p = use.payload as { name?: unknown; tool?: unknown; command?: unknown };
  if (typeof p.name === "string" && p.name) return p.name;
  if (typeof p.tool === "string" && p.tool) return p.tool;
  if (typeof p.command === "string") return "exec";
  return "Werkzeug";
}

export function inputOf(use: NormalizedEvent): Record<string, unknown> {
  const raw = (use.payload as { input?: unknown }).input;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return { value: raw };
    }
  }
  return {};
}

const TARGET_KEYS = ["command", "cmd", "file_path", "filePath", "path", "files", "pattern", "query", "url", "description", "prompt"] as const;

function targetOf(use: NormalizedEvent, kind: StepKind): string {
  const input = inputOf(use);
  const direct = (use.payload as { command?: unknown }).command;
  if (kind === "run" && typeof direct === "string") return oneLine(direct);
  if (kind === "plan") {
    const todos = input.todos;
    if (Array.isArray(todos)) return `${todos.length} Punkte`;
  }
  for (const key of TARGET_KEYS) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) return oneLine(value);
    if (Array.isArray(value) && value.every((v) => typeof v === "string")) return oneLine(value.join(" "));
  }
  const first = Object.values(input).find((v) => typeof v === "string" && v.trim());
  return typeof first === "string" ? oneLine(first) : "";
}

function oneLine(text: string, max = 120): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function resultShort(result: NormalizedEvent): string {
  const p = result.payload as { error?: unknown; output?: unknown; content?: unknown; exitCode?: unknown };
  const text = [p.error, p.output, p.content].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const first = (text ?? result.summary ?? "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return first ? oneLine(first, 90) : "";
}

function isError(result: NormalizedEvent): boolean {
  const p = result.payload as { isError?: unknown; exitCode?: unknown };
  return p.isError === true || (typeof p.exitCode === "number" && p.exitCode !== 0);
}

function describe(use: NormalizedEvent | null, result: NormalizedEvent | null): Step {
  const event = (use ?? result)!;
  const name = toolName(event);
  const localName = name.split(/\.|__|\//).at(-1) ?? name;
  // ACP liefert Kategorien auch dann, wenn der Titel eine freie Beschreibung ist.
  const category = typeof event.payload.kind === "string" ? event.payload.kind : "";
  const aliases: Record<string, string> = { execute: "exec", delete: "edit", move: "edit", think: "plan" };
  const rule = KIND_RULES.find(([re]) => re.test(localName)) ?? KIND_RULES.find(([re]) => re.test(aliases[category] ?? category));
  const kind = rule?.[1] ?? "other";
  const step: Step = {
    key: (use ?? result)!.seq,
    use,
    result: null,
    verb: rule?.[2] ?? name,
    kind,
    target: use ? targetOf(use, kind) : "",
    state: "running",
    short: "",
  };
  if (result) settle(step, result);
  return step;
}

function settle(step: Step, result: NormalizedEvent): void {
  step.result = result;
  step.state = isError(result) ? "error" : "ok";
  step.short = resultShort(result);
}

const COUNT_WORDS: Partial<Record<StepKind, [string, string]>> = {
  read: ["gelesen", "gelesen"],
  edit: ["bearbeitet", "bearbeitet"],
  run: ["ausgeführt", "ausgeführt"],
  search: ["Suche", "Suchen"],
  fetch: ["Abruf", "Abrufe"],
};

/** Die gefaltete Zeile: „4 Schritte · 2 gelesen · 1 bearbeitet · 1 Fehler · 38 s“. */
export function workSummary(work: Work): string {
  const steps = stepsOf(work);
  const parts = [`${steps.length} ${steps.length === 1 ? "Schritt" : "Schritte"}`];
  const counts = new Map<StepKind, number>();
  for (const s of steps) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  for (const [kind, words] of Object.entries(COUNT_WORDS) as [StepKind, [string, string]][]) {
    const n = counts.get(kind) ?? 0;
    if (n > 0) parts.push(`${n} ${n === 1 ? words[0] : words[1]}`);
  }
  const errors = steps.filter((s) => s.state === "error").length;
  if (errors > 0) parts.push(`${errors} ${errors === 1 ? "Fehler" : "Fehler"}`);
  const ms = Date.parse(work.endTs) - Date.parse(work.startTs);
  if (Number.isFinite(ms) && ms >= 1000) parts.push(durationText(ms));
  return parts.join(" · ");
}

function durationText(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(s % 60).padStart(2, "0")} s`;
}

/** Der laufende Schritt (Schimmer): der letzte ohne Ergebnis, solange die Arbeit läuft. */
export function currentStep(work: Work): Step | null {
  if (!work.running) return null;
  const steps = stepsOf(work);
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i]!.state === "running") return steps[i]!;
  return null;
}
