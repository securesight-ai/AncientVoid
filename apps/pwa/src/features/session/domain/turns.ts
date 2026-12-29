import type { SessionEvent } from "./session-event.ts";
import type { ArtifactRef } from "@ancientvoid/contracts";
import { isEmptyThinking, isShellEvent, istEinleitung, showInChat, toolIdOf } from "./event-filter.ts";
import { istKontextMeldung, kontextNotiz } from "./kontext-note.ts";
import { describe, settle, type Step, type Work } from "./steps.ts";

export { activityOf, currentStep, inputOf, isQuestionStep, stepsOf, toolName, workSummary } from "./steps.ts";
export type { Step, Work } from "./steps.ts";

/**
 * EPIC-P43 T43.4 (Epic §3.5): der Chat in Zügen. Eine reine Funktion über den Ereignisstrom:
 * Nutzernachricht → Arbeit (Werkzeugaufrufe als Schritte mit Verb, Ziel, Ergebnis-Kurzform) → Antwort.
 *
 * - Text des Agenten **vor** dem ersten Schritt und **nach** dem letzten steht offen im Chat; Text
 *   zwischen Schritten gehört zur Arbeit und faltet mit ihr — außer er ist mehr als eine Einleitung
 *   (BUG-0474): Eine Nachricht bleibt offen, auch wenn noch Schritte folgen.
 * - Denken steht nie offen: es ist immer eine Notiz der Arbeit, auch ohne Schritt und nach dem letzten.
 * - Systemereignisse erscheinen nicht (wie bisher: `showInChat`); sie bleiben vollständig im Verlauf.
 * - Unbekannte Ereignistypen werden gezählt und als eine Zeile gezeigt (fail loud), nie verschluckt.
 * - Nichts hier ist Zustand: auf/zu entscheidet die Ansicht (Gerätezustand, K7).
 */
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
 * BUG-0346: die Kontext- und Verdichtungs-Meldungen eines Zugs werden zu EINER
 * Sammelzeile zusammengezogen. Einzeln standen sie nach der Antwort im Chat, und
 * weil sie den Puffer der offenen Agententexte ins Arbeits-Block zurueckwarfen,
 * versank die Antwort im zugeklappten „Arbeit“-Block — uebrig blieb als letzter
 * sichtbarer Satz: „pi: Kontext verdichtet“. Der Leser hielt das fuer die Antwort.
 */
interface KontextItem {
  kind: "kontext";
  key: string;
  seq: number;
  text: string;
}

/** Rückfrage des Agenten als Werkzeugaufruf (AskUserQuestion u. a.) — im Überblick eine eigene, nie gefaltete Zeile. */
export interface QuestionItem {
  kind: "question";
  key: string;
  seq: number;
  ts: string;
  texts: string[];
  /** Kurzform der Antwort; leer, solange keine da ist. */
  answer: string;
}

/**
 * EPIC-P117 (ADR-0155 §2): die Einmalwahl eines Zugs, wie der Hub sie gemeldet hat — die Kennzeichnung
 * am eigenen Prompt. „angewendet“ steht erst mit dem Echo `session.steer.model`: eine Wahl ist kein
 * Beleg für das verwendete Modell. Blieb das Echo aus, obwohl gewählt war, ist die Wahl „unbestätigt“.
 */
export type TurnModelMark = { state: "applied"; model: string } | { state: "unconfirmed" };

/**
 * Die Einmalwahl dieses Geräts, deren Echo noch aussteht: der erste eigene Prompt nach `afterSeq` mit
 * dem abgegangenen Text ist der gemeinte (Gerätezustand wie der Entwurf — keine Session-Wahrheit, K7).
 * Ohne sie sähe ein Hub, der die Wahl nie kannte, wie ein Zug ohne Wahl aus.
 */
export interface OwnTurnChoice {
  model: string;
  /** Wortgleich, wie er abging — der Hub journalisiert ihn als `session.prompt` (K5: Summary = die ersten 200 Zeichen). */
  text: string;
  afterSeq: number;
}

export type ChatItem =
  | { kind: "event"; event: SessionEvent; turnModel?: TurnModelMark }
  | Work
  | ArtifactsItem
  | KontextItem
  | QuestionItem
  | { kind: "unknown"; key: string; count: number; firstSeq: number };

/** Zeitstempel eines Chat-Eintrags — für den Tages-Trenner (Sammelzeile ohne Zeit: undefined). */
export function itemTs(item: ChatItem): string | undefined {
  if (item.kind === "event") return item.event.ts;
  if (item.kind === "work") return item.startTs;
  if (item.kind === "artifacts" || item.kind === "question") return item.ts;
  return undefined;
}

const str = (v: unknown, max = 4096): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

/** Verweise aus dem Ereignis — nur wohlgeformte; ein kaputtes Ereignis zählt als unbekannt (fail loud). */
function artifactsOf(e: SessionEvent): ArtifactsItem | null {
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
function markSaveFailed(items: ChatItem[], e: SessionEvent): void {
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
function markSaved(items: ChatItem[], e: SessionEvent): void {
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

function inChat(e: SessionEvent): boolean {
  return showInChat(e) && !(e.type === "system" && QUIET_SYSTEM.has(e.payload.kind));
}

function isTurnStart(e: SessionEvent): boolean {
  const kind = e.payload.kind;
  return e.type === "user" || kind === "session.prompt" || kind === "session.resumed";
}

export function isTurnEnd(e: SessionEvent): boolean {
  return e.payload.kind === "session.turn_end";
}

/** EPIC-P117: die Absicht des Hubs (`session.turn_model`) und das Echo eines Zugs (`session.steer`). */
type TurnModelNote = { intent: string } | { echo: { ok: unknown; model: unknown } };

function turnModelNote(e: SessionEvent): TurnModelNote | null {
  if (e.type !== "system") return null;
  const p = e.payload as { kind?: unknown; steerKind?: unknown; ok?: unknown; model?: unknown };
  if (p.kind === "session.turn_model" && typeof p.model === "string") return { intent: p.model };
  if (p.kind === "session.steer" && p.steerKind === "prompt") return { echo: { ok: p.ok, model: p.model } };
  return null;
}

/** Das Echo eines angenommenen Zugs entscheidet die Kennzeichnung am eigenen Prompt (`at` in `items`). */
function markTurnModel(items: ChatItem[], at: number, chosen: string | null, echo: { ok: unknown; model: unknown }): void {
  const prompt = at >= 0 ? items[at] : undefined;
  if (!prompt || prompt.kind !== "event" || echo.ok !== true) return;
  const turnModel: TurnModelMark | undefined =
    typeof echo.model === "string" ? { state: "applied", model: echo.model } : chosen === null ? undefined : { state: "unconfirmed" };
  if (turnModel) items[at] = { ...prompt, turnModel };
}

/** Der Prompt, zu dem dieses Gerät die Wahl getroffen hat: nach `afterSeq` abgegangen und wortgleich —
 *  die Seq allein reichte nicht, kann die Antwort des Hubs doch vor ihrem Ereignis eintreffen. */
function isOwnPrompt(e: SessionEvent, own: OwnTurnChoice): boolean {
  if (e.type !== "user" || e.seq <= own.afterSeq) return false;
  const text = (e.payload as { text?: unknown }).text;
  return typeof text === "string" ? text === own.text : e.summary === own.text.slice(0, 200);
}

/** Text des Agenten, der zur Arbeit gehören kann (Zwischentext, Denken). */
function isAgentText(e: SessionEvent): boolean {
  return (e.type === "assistant" || e.type === "thinking") && !isEmptyThinking(e);
}

function unknownItem(items: ChatItem[], e: SessionEvent): void {
  const last = items.at(-1);
  if (last?.kind === "unknown") last.count += 1;
  else items.push({ kind: "unknown", key: `unknown-${e.seq}`, count: 1, firstSeq: e.seq });
}

/** Offener Text an seiner Stelle: vor den Zeilen, die nach ihm kamen (Fehler, Ergebnisse) — nie vor die Arbeit. */
function insertInOrder(items: ChatItem[], event: SessionEvent): void {
  let at = items.length;
  while (at > 0) {
    const before = items[at - 1]!;
    const seq = before.kind === "event" ? before.event.seq : before.kind === "work" ? -1 : before.kind === "unknown" ? before.firstSeq : before.seq;
    if (seq <= event.seq) break;
    at -= 1;
  }
  items.splice(at, 0, { kind: "event", event });
}

/**
 * `tail`: wohin der jüngste Text eines noch laufenden Zugs gehört — als Notiz in die offene Arbeit
 * („work“, Details) oder offen darunter („open“, Überblick: dort ist die Arbeit nur eine Zeile, und
 * eine eben fertige Antwort oder Frage verschwände darin bis zum Zugende).
 */
export function turnsOf(events: readonly SessionEvent[], live: boolean, own: OwnTurnChoice | null = null, tail: "work" | "open" = "work"): ChatItem[] {
  const items: ChatItem[] = [];
  let work: Work | null = null;
  let hasStep = false;
  // Agententext nach dem letzten Schritt: Zwischentext, falls noch ein Schritt kommt, sonst Antwort.
  let pending: SessionEvent[] = [];
  const byTool = new Map<string, Step>();
  // Kontextmeldungen des laufenden Zugs — sie werden am Zugende zu einer Zeile.
  let kontextMeldungen: SessionEvent[] = [];
  // EPIC-P117: der eigene Prompt des laufenden Zugs und die dafür gewählte Einmalwahl (Hub-Absicht oder Gerät).
  let promptAt = -1;
  let chosen: string | null = null;
  let ownLeft: OwnTurnChoice | null = own;

  const flushKontext = () => {
    const notiz = kontextNotiz(kontextMeldungen);
    kontextMeldungen = [];
    if (notiz) items.push({ kind: "kontext", key: `kontext-${notiz.seq}`, seq: notiz.seq, text: notiz.text });
  };

  const startWork = (e: SessionEvent): Work => {
    flushKontext();
    const started: Work = { kind: "work", key: `work-${e.seq}`, entries: [], running: true, startTs: e.ts, endTs: e.ts };
    items.push(started);
    hasStep = false;
    return started;
  };
  /** Was zur Arbeit gehört, wird ihre Notiz: Denken und Einleitungen. Eine Nachricht dazwischen bleibt offen (BUG-0474). */
  const flushAsNotes = (into: Work) => {
    for (const event of pending) {
      if (istEinleitung(event)) into.entries.push({ kind: "note", event });
      else insertInOrder(items, event);
    }
    pending = [];
  };
  /** Denken in die Arbeit, Text offen in den Chat. `pending` gibt es nur, solange eine Arbeit besteht. */
  const flushAsAnswer = () => {
    for (const e of pending) {
      if (e.type === "thinking" && work) work.entries.push({ kind: "note", event: e });
      else insertInOrder(items, e);
    }
    pending = [];
    flushKontext();
  };
  const closeTurn = (ended: SessionEvent | null) => {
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
      promptAt = inChat(e) ? items.length : -1;
      chosen = null;
      // Ein Hub, der die Wahl nie kannte, journalisiert nichts — dann gilt die Wahl dieses Geräts.
      if (ownLeft !== null && isOwnPrompt(e, ownLeft)) {
        chosen = ownLeft.model;
        ownLeft = null;
      }
      if (inChat(e)) items.push({ kind: "event", event: e });
      continue;
    }
    if (isTurnEnd(e)) {
      closeTurn(e);
      continue;
    }
    const note = turnModelNote(e);
    if (note && "echo" in note) markTurnModel(items, promptAt, chosen, note.echo);
    else if (note) chosen = note.intent;
    // EPIC-P126: Der Befehl eines Menschen und sein Ergebnis stehen offen im Chat, an ihrer
    // Stelle — nie in der gefalteten Arbeit des Agenten.
    if (isShellEvent(e)) {
      if (work && hasStep) flushAsNotes(work);
      items.push({ kind: "event", event: e });
      continue;
    }
    if (e.type === "tool_use" || e.type === "tool_result") {
      work ??= startWork(e);
      if (hasStep) flushAsNotes(work);
      else {
        // Die Arbeit begann mit Denken: Text vor dem ersten Schritt steht offen davor.
        const before = pending.filter((p) => p.type !== "thinking");
        pending = pending.filter((p) => p.type === "thinking");
        flushAsNotes(work);
        items.splice(items.indexOf(work), 0, ...before.map((event): ChatItem => ({ kind: "event", event })));
        hasStep = true;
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
      if (e.type === "thinking") work ??= startWork(e);
      if (work) {
        pending.push(e);
        work.endTs = e.ts;
      } else items.push({ kind: "event", event: e });
      continue;
    }
    // Fehler und die wenigen Systemzeilen, die der Chat schon heute zeigt, stehen offen.
    // Der wartende Text bleibt offen: ob er Antwort oder Zwischentext ist, entscheidet erst der nächste Schritt.
    if (e.type === "error" || inChat(e)) items.push({ kind: "event", event: e });
  }
  // Stromende: läuft die Session noch, bleibt die Arbeit offen.
  if (work !== null && !live) closeTurn(null);
  else if (work !== null && hasStep && tail === "work") flushAsNotes(work);
  flushAsAnswer();
  return items;
}
