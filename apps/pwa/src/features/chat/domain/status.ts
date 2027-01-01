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
  /** Das Gespräch wird zusammengefasst — eine eigene ruhige Zeile, kein „Ich prüfe etwas“. */
  | "compacting"
  /** ADR-0199: Das Modell startet, die Frage wartet im Hub und geht danach von selbst los. */
  | "engine_starting"
  | "paused"
  | "done"
  /** Der Zug ist gescheitert; die Endung nennt den Grund, soweit der Hub ihn kennt (sim/P0082). */
  | "failed"
  | "failed_unreachable"
  | "failed_refused"
  | "failed_limit"
  | "failed_context"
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

/**
 * Die Meldungen der Harnesses zum Zusammenfassen (ADR-0177-freie Zählung): FreeHand/ACP,
 * Claude, Codex und pi melden start/end verschieden, pi zusätzlich automatisch.
 */
function compactionMeldung(event: ChatEvent): "start" | "end" | null {
  const kind = typeof event.payload.kind === "string" ? event.payload.kind : "";
  if (!/(?:\.|_)(?:auto_)?compaction_(start|end)$/.test(kind)) return null;
  return kind.endsWith("start") ? "start" : "end";
}

/** Fehlerart des Hubs (`ProviderErrorCategory`) → die Zeile, die dem Menschen weiterhilft. */
const FAILURES: Readonly<Record<string, ChatStatusId>> = {
  network: "failed_unreachable", server: "failed_unreachable", auth: "failed_refused", quota: "failed_limit", rate_limit: "failed_limit", context: "failed_context",
};

export function isFailed(id: ChatStatusId): boolean {
  return id.startsWith("failed");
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
  { id: "compacting", when: (e) => compactionMeldung(e) === "start" },
  { id: "engine_starting", when: (e) => e.payload.kind === "inference.slot_wait" && e.payload.grund === "modell_startet" },
  // Zu Ende oder abgebrochen: eine spätere Antwort oder Aktion löst die Zeile ohnehin ab.
  { id: "writing", when: (e) => compactionMeldung(e) === "end" },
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
    resolve: (e) => FAILURES[String(e.payload.category)] ?? "failed",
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
    // Das Ende eines gescheiterten Zugs ist kein „Fertig“: sonst stünde da nichts, und die Antwort fehlte ohne ein Wort.
    if (event.payload.kind === "session.turn_end" && event.payload.reason === "error") {
      if (!isFailed(current)) current = "failed";
      continue;
    }
    // Das Warten auf das Modell endet mit dem Start des Agenten — oder damit, dass jemand die Frage zurücknimmt.
    if (current === "engine_starting" && (event.payload.kind === "session.started" || event.payload.kind === "session.unqueued")) {
      current = event.payload.kind === "session.started" ? "sending" : "interrupted";
      continue;
    }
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
 * Seit wann die Zusammenfassung läuft — `null`, wenn keine läuft.
 *
 * Fehlt das Ende (Absturz, Neustart), endet die Anzeige mit der nächsten Antwort oder Aktion:
 * `statusOf` entscheidet, und die Zeile hängt nur, solange die Zusammenfassung die letzte
 * Meldung ist.
 */
export function compactingSince(events: readonly ChatEvent[]): string | null {
  let seit: string | null = null;
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
    const meldung = compactionMeldung(event);
    if (meldung === "start") seit = event.ts;
    else if (meldung === "end") seit = null;
  }
  return seit;
}

/**
 * Die Dauer in Alltagssprache, geglättet: unter anderthalb Minuten in Zehnerschritten, danach
 * in Minuten. Eine Sekundenzahl, die bei jedem Blick anders ist, nimmt niemand als Auskunft ab.
 */
export function dauerSeit(seitIso: string, jetztMs: number = Date.now()): { key: "chat.status_seconds" | "chat.status_minutes"; n: number } {
  const begonn = Date.parse(seitIso);
  const Sekunden = Number.isFinite(begonn) ? Math.max(0, Math.round((jetztMs - begonn) / 1000)) : 0;
  if (Sekunden < 90) return { key: "chat.status_seconds", n: Math.max(10, Math.round(Sekunden / 10) * 10) };
  return { key: "chat.status_minutes", n: Math.max(1, Math.round(Sekunden / 60)) };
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
const BUSY: ReadonlySet<ChatStatusId> = new Set(["sending", "writing", "thinking", "working", "searching", "reading", "running", "approval", "compacting", "engine_starting"]);

export function isBusy(id: ChatStatusId): boolean {
  return BUSY.has(id);
}
