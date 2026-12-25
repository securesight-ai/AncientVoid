import { assistantMessages } from "@ancientvoid/contracts";
import type { FilterPreset } from "./event-filter.ts";
import { FILTERS } from "./event-filter.ts";
import type { SessionEvent } from "./session-event.ts";
import type { SessionTab } from "./session-tab.ts";
import { placeOf, type Place } from "./chat-place.ts";
import { inputOf, isQuestionStep, stepsOf, turnsOf, type ChatItem, type OwnTurnChoice, type QuestionItem, type Step } from "./turns.ts";

/**
 * Wie viel der Chat zeigt. Gespeichert ist je Gerät genau **ein** Wert (`FilterPreset`,
 * `ancientvoid.filter`); Stufe und Ansicht (Chat oder Verlauf) leiten sich daraus ab:
 *
 * - `overview` (lesen): Nachrichten, Fragen, Fehler, Ergebnisse — Arbeit ist eine Zeile, Denken fehlt.
 * - `details` (details): die Züge mit Schritten; Denken als zugeklappte Notiz der Arbeit.
 * - `all` (debuggen, ueberwachen): der Verlauf, Ereignis für Ereignis.
 */
export type ChatLevel = "overview" | "details" | "all";
export const CHAT_LEVELS: readonly ChatLevel[] = ["overview", "details", "all"];

/** Gespeicherter Wert → Voreinstellung. „lesen“ von früher ist der Überblick, ein gespeicherter Verlauf bleibt „Alles“. */
export function presetOfStored(stored: string | null): FilterPreset {
  return stored === "details" || stored === "ueberwachen" || stored === "debuggen" ? stored : "lesen";
}

export function levelOf(preset: FilterPreset): ChatLevel {
  if (preset === "lesen") return "overview";
  return preset === "details" ? "details" : "all";
}

/** „Alles“ beginnt immer ungefiltert — „Überwachen“ ist eine Wahl innerhalb der Stufe. */
export function presetOf(level: ChatLevel): FilterPreset {
  if (level === "overview") return "lesen";
  return level === "details" ? "details" : "debuggen";
}

/** Chat und Verlauf sind dieselbe Fläche: welche gilt, sagt die Stufe, nicht der Reiter. */
export function tabForLevel(tab: SessionTab, level: ChatLevel): SessionTab {
  if (tab !== "chat" && tab !== "verlauf") return tab;
  return level === "all" ? "verlauf" : "chat";
}

/** Meldungen ohne Folge für den Leser; sie stehen in „Details“ und „Alles“. */
const QUIET_IN_OVERVIEW: ReadonlySet<unknown> = new Set(["session.skill_chain"]);

function questionItem(step: Step): QuestionItem {
  const use = step.use!;
  const input = inputOf(use);
  const raw = Array.isArray(input.questions) ? input.questions : [input];
  const texts = raw.flatMap((q) => {
    const { question, prompt, message } = (q ?? {}) as Record<string, unknown>;
    const text = [question, prompt, message].find((v) => typeof v === "string" && v.trim());
    return typeof text === "string" ? [text] : [];
  });
  return { kind: "question", key: `question-${use.seq}`, seq: use.seq, ts: use.ts, texts: texts.length > 0 ? texts : [use.summary], answer: step.short };
}

function overviewOf(items: readonly ChatItem[]): ChatItem[] {
  const out: ChatItem[] = [];
  items.forEach((item, i) => {
    if (item.kind === "kontext") return;
    if (item.kind === "event" && (item.event.type === "thinking" || QUIET_IN_OVERVIEW.has(item.event.payload.kind))) return;
    if (item.kind !== "work") return void out.push(item);
    const steps = stepsOf(item);
    // Reines Denken ist nur eine Zeile, solange es geschieht; danach hat es nichts zu sagen.
    const answered = () => items.slice(i + 1).some((next) => next.kind === "event" && next.event.type === "assistant");
    if (steps.length > 0 || (item.running && !answered())) out.push(item);
    for (const step of steps) if (isQuestionStep(step)) out.push(questionItem(step));
  });
  return out;
}

/** Die Züge des Chats in der gewählten Stufe. „Alles“ zeigt Ereignisse, keine Züge. */
export function chatItemsOf(events: readonly SessionEvent[], live: boolean, level: ChatLevel, own: OwnTurnChoice | null = null): ChatItem[] {
  if (level === "all") return [];
  // BUG-0471: die Abschnitte einer Antwort sind im Chat eine Nachricht; der Verlauf („Alles“) zeigt jedes Ereignis.
  const messages = assistantMessages(events);
  return level === "overview" ? overviewOf(turnsOf(messages, live, own, "open")) : turnsOf(messages, live, own);
}

/** Wo eine Fundstelle zu sehen ist: die gewählte Stufe, solange sie das Ereignis zeigt, sonst die nächste, die es tut. */
export function revealAt(events: readonly SessionEvent[], seq: number, preset: FilterPreset, live: boolean): { preset: FilterPreset; place: Place | null } {
  const event = events.find((e) => e.seq === seq);
  if (!event) return { preset, place: null };
  // BUG-0471: ein späterer Abschnitt einer Nachricht führt zu ihrem Anfang — der Zeile, die die Nachricht zeigt.
  const anker =
    event.type === "assistant"
      ? assistantMessages(events).find((e) => e.type === "assistant" && e.seq <= seq && (e.endSeq ?? e.seq) >= seq)?.seq ?? seq
      : seq;
  const from = CHAT_LEVELS.indexOf(levelOf(preset));
  for (const level of CHAT_LEVELS.slice(from)) {
    if (level === "all") break;
    const place = placeOf(chatItemsOf(events, live, level), anker);
    if (place && !(level === "overview" && place.thinking)) return { preset: presetOf(level), place };
  }
  const kept = levelOf(preset) === "all" && FILTERS.find((f) => f.id === preset)!.keep(event);
  return { preset: kept ? preset : "debuggen", place: null };
}
