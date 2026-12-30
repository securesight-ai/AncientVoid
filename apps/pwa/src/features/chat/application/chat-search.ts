import type { ConversationHit } from "@ancientvoid/contracts";
import { readPeriod, type ChatPeriod } from "../domain/period.ts";
import type { ChatSearchPort } from "./ports.ts";

/** So lange nach dem letzten Tastendruck fragt die Suche den Hub. */
const TYPING_MS = 180;
/** Die Suche nach dem Sinn kostet einen Modellaufruf und wartet, bis wirklich niemand mehr tippt. */
const MEANING_MS = 700;

/**
 * Die Suche im Verlauf (ADR-0191): was im Feld steht, was gefunden wurde und was noch läuft.
 *
 * Beim Tippen bleiben die alten Treffer stehen, bis die neuen da sind, damit die Liste nicht flackert. Gibt der genannte
 * Zeitraum nichts her, zählt der ganze Verlauf. Reichen die Wörter nicht, sucht der Hub nach dem Sinn, wenn er das kann.
 */
export interface ChatSearchState {
  text: string;
  phase: "idle" | "searching" | "ready" | "failed";
  period: ChatPeriod | null;
  /** Im Zeitraum war nichts; die Treffer stammen aus dem ganzen Verlauf. */
  widened: boolean;
  /** Es steht eine Antwort da. Vorher zeigt die Leiste weiter den Verlauf statt einer leeren Liste. */
  answered: boolean;
  /** Danach wurde statt der vertippten Wörter gesucht. */
  corrected: readonly string[];
  sure: readonly ConversationHit[];
  maybe: readonly ConversationHit[];
  /** Die Suche nach dem Sinn: der Hub kann sie nicht, sie ist zu haben, läuft, ist fertig oder blieb stumm. */
  meaning: "none" | "offered" | "searching" | "done" | "silent";
}

export const NO_SEARCH: ChatSearchState = { text: "", phase: "idle", period: null, widened: false, answered: false, corrected: [], sure: [], maybe: [], meaning: "none" };

export interface ChatSearch {
  type(text: string): void;
  /** Sofort suchen: Eingabetaste oder neuer Versuch nach einem Ausfall. */
  now(): void;
  dropPeriod(): void;
  askMeaning(): void;
  stop(): void;
}

export interface ChatSearchDeps {
  port: ChatSearchPort;
  /** `null`, solange das Chat-Profil noch lädt. */
  project: () => string | null;
  now: () => Date;
  publish: (state: ChatSearchState) => void;
}

export function createChatSearch({ port, project, now, publish }: ChatSearchDeps): ChatSearch {
  let state = NO_SEARCH;
  let rest = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = new AbortController();

  const set = (patch: Partial<ChatSearchState>): void => {
    state = { ...state, ...patch };
    publish(state);
  };
  /** Alles Laufende gilt nicht mehr; das neue Signal gehört der nächsten Anfrage. */
  const restart = (): AbortSignal => {
    clearTimeout(timer);
    timer = undefined;
    running.abort();
    running = new AbortController();
    return running.signal;
  };

  const askWords = async (): Promise<void> => {
    const signal = restart();
    const home = project();
    if (home === null) return set({ phase: "failed" });
    const { period } = state;
    set({ phase: "searching" });
    try {
      let answer = await port.words({ project: home, q: rest, from: period?.from ?? null, to: period?.to ?? null }, signal);
      let widened = false;
      if (period && rest !== "" && answer.results.length === 0 && !signal.aborted) {
        answer = await port.words({ project: home, q: rest, from: null, to: null }, signal);
        widened = answer.results.length > 0;
      }
      if (signal.aborted) return;
      const sure = answer.results.filter((one) => one.sure);
      const canMean = answer.meaning && rest !== "";
      set({ phase: "ready", answered: true, widened, corrected: answer.corrected, sure, maybe: answer.results.filter((one) => !one.sure), meaning: !canMean ? "none" : sure.length > 0 ? "offered" : "searching" });
      if (canMean && sure.length === 0) timer = setTimeout(() => void askForMeaning(home, signal), MEANING_MS);
    } catch {
      if (!signal.aborted) set({ phase: "failed", answered: false, widened: false, corrected: [], sure: [], maybe: [], meaning: "none" });
    }
  };

  const askForMeaning = async (home: string, signal: AbortSignal): Promise<void> => {
    set({ meaning: "searching" });
    const answer = await port.meaning({ project: home, q: rest }, signal).catch(() => null);
    if (signal.aborted) return;
    if (answer?.status !== "ready") return set({ meaning: "silent" });
    // Was das Modell nennt, steht vorn; ein schwacher Worttreffer dafür nicht noch einmal.
    const picked = answer.results.filter((one) => !state.sure.some((known) => known.sessionId === one.sessionId));
    const known = (one: ConversationHit): ConversationHit => state.maybe.find((weak) => weak.sessionId === one.sessionId) ?? one;
    set({ meaning: "done", maybe: [...picked.map(known), ...state.maybe.filter((weak) => !picked.some((one) => one.sessionId === weak.sessionId))] });
  };

  const type = (text: string): void => {
    restart();
    const read = readPeriod(text, now());
    rest = read.rest.trim();
    if (rest.length < 2 && read.period === null) {
      state = NO_SEARCH;
      return set({ text });
    }
    set({ text, period: read.period, phase: "searching" });
    timer = setTimeout(() => void askWords(), TYPING_MS);
  };

  return {
    type,
    now: () => {
      if (state.phase === "failed" || (state.phase === "searching" && timer !== undefined)) void askWords();
    },
    dropPeriod: () => type(rest),
    askMeaning: () => {
      const home = project();
      if (home !== null) void askForMeaning(home, running.signal);
    },
    stop: () => void restart(),
  };
}
