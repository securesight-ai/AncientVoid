import type { ChatEvent } from "./transcript.ts";

/**
 * Chat-Fassade WP3 — die Statuszeile.
 *
 * Eine einzige Zeile in Alltagssprache, die mit den Ereignissen wechselt. Sie sagt, was der
 * Assistent gerade tut, aber **nie** Werkzeugnamen, Kommandozeilen oder Denk-Inhalte. Diese
 * Datei entscheidet nur, *welche* Zeile gemeint ist (eine Id); den Text holt die Präsentation
 * aus dem i18n-Katalog. So bleibt die Domäne sprachunabhängig und testbar.
 */
export type ChatStatusId =
  | "idle"
  | "sending"
  | "writing"
  | "thinking"
  | "working"
  | "searching"
  | "reading"
  | "running"
  | "approval"
  | "paused"
  | "done"
  | "failed"
  | "interrupted";

/** Was in einem Zug nachweislich getan wurde — für die Erklärung unter einer Antwort. */
export interface ChatWork {
  searched: boolean;
  read: boolean;
  ran: boolean;
}

export const NO_WORK: ChatWork = { searched: false, read: false, ran: false };

export function workOf(events: Iterable<ChatEvent>): ChatWork {
  const work = { ...NO_WORK };
  for (const event of events) {
    if (event.type !== "tool_use") continue;
    const id = workStatusOf(event);
    if (id === "searching") work.searched = true;
    else if (id === "reading") work.read = true;
    else if (id === "running") work.ran = true;
  }
  return work;
}

/** Die Reihenfolge sagt nur: eine spätere Meldung im Strom gewinnt. */
/**
 * Was ein Schritt in Alltagssprache heißt. Der Name des Werkzeugs bleibt außen vor; gesagt wird
 * nur, ob gerade im Netz gesucht, in Unterlagen gelesen oder etwas ausgeführt wird — damit die
 * Statuszeile mehr ist als ein ewiges „Ich prüfe etwas“.
 */
const WORK_KINDS: readonly { id: ChatStatusId; test: RegExp }[] = [
  { id: "searching", test: /(web|search|suche|fetch|browse|http|url|internet)/i },
  { id: "reading", test: /^(read|grep|glob|list|ls|cat|view|open|datei|ordner|notiz)/i },
  { id: "running", test: /^(bash|write|edit|patch|apply|run|exec|command|terminal|task)/i },
];

function workStatusOf(event: ChatEvent): ChatStatusId {
  const name = typeof event.payload.name === "string" ? event.payload.name : "";
  return WORK_KINDS.find((kind) => kind.test.test(name))?.id ?? "working";
}

const SIGNALS: readonly { id: ChatStatusId; when: (event: ChatEvent) => boolean; resolve?: (event: ChatEvent) => ChatStatusId }[] = [
  { id: "sending", when: (e) => e.type === "user" || e.payload.kind === "session.prompt" },
  {
    id: "writing",
    when: (e) =>
      e.type === "assistant" ||
      e.payload.kind === "session.steer" ||
      e.payload.kind === "session.resumed" ||
      e.payload.kind === "session.turn_model",
  },
  { id: "thinking", when: (e) => e.type === "thinking" },
  { id: "working", when: (e) => e.type === "tool_use" || e.type === "tool_result", resolve: workStatusOf },
  { id: "approval", when: (e) => e.type === "gate" || e.payload.kind === "session.gate" || e.payload.kind === "approval.requested" },
  { id: "working", when: (e) => e.payload.kind === "session.approval_decided" && e.payload.status === "approved" },
  { id: "interrupted", when: (e) => e.payload.kind === "session.interrupted" || e.payload.kind === "session.stopped" || (e.payload.kind === "session.approval_decided" && e.payload.status === "rejected") },
  {
    id: "failed",
    when: (e) =>
      e.type === "error" ||
      e.payload.kind === "session.error" ||
      e.payload.kind === "session.start_failed" ||
      e.payload.kind === "session.resume_failed" ||
      e.payload.kind === "provider.error",
  },
  { id: "done", when: (e) => e.payload.kind === "session.turn_end" },
];

/**
 * Die Status-Id aus dem Ereignisstrom. Ohne Ereignis gilt `fallback` — typisch „idle“ vor
 * der ersten Frage und „done“ für eine geladene, abgeschlossene Sitzung.
 */
export function statusOf(events: readonly ChatEvent[], fallback: ChatStatusId = "idle"): ChatStatusId {
  let current = fallback;
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
    for (const signal of SIGNALS) {
      if (signal.when(event)) {
        current = signal.resolve?.(event) ?? signal.id;
        break;
      }
    }
  }
  return current;
}

/**
 * Der Zustand der Sitzung selbst (`GET /api/sessions/:id`) — als Anker, wenn der Strom keine
 * eindeutige Meldung trägt. Ein laufender Zug ohne neues Ereignis bleibt „working“; eine
 * wartende Freigabe hat Vorrang, weil sie die einzige Handlung ist, die weiterhilft.
 */
export function statusFromSession(session: { status?: unknown } | null, fallback: ChatStatusId = "idle"): ChatStatusId {
  if (!session) return fallback;
  // Die echten Zustände des Hubs (`SESSION_STATUSES`): idle, starting, working,
  // waiting_approval, parked, stopping, stopped, interrupted, error.
  switch (typeof session.status === "string" ? session.status : "") {
    case "waiting_approval":
      return "approval";
    // Der Sitzungsstatus allein weiß nichts über Werkzeuge. „Ich prüfe etwas“ ist nur ehrlich,
    // wenn ein Werkzeug läuft (das melden die Ereignisse unten); sonst schreibt die Sitzung.
    case "working":
    case "starting":
      return "writing";
    case "stopping":
      return "working";
    case "parked":
      return "paused";
    case "error":
      return "failed";
    case "interrupted":
    case "stopped":
      return "interrupted";
    default:
      return fallback;
  }
}

/** Läuft noch etwas? Nur dann darf eine neue Frage als „wartet“ eingereiht werden. */
const BUSY: ReadonlySet<ChatStatusId> = new Set(["sending", "writing", "thinking", "working", "searching", "reading", "running", "approval"]);

export function isBusy(id: ChatStatusId): boolean {
  return BUSY.has(id);
}
