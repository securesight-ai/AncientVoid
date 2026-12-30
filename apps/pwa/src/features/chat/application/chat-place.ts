import type { SharedPosition } from "@ancientvoid/contracts";

export type ChatPlaceProblem = "denied" | "unavailable" | "timeout" | "insecure";

/** Der Standort dieses Geräts. Scheitert die Messung, wirft `locate` ein {@link ChatPlaceProblem}. */
export interface ChatLocatorPort {
  /** `null` = das Gerät kann es; sonst, warum nicht. */
  unusable(): ChatPlaceProblem | null;
  /** true, wenn die Messung keine Nachfrage des Geräts auslöst. */
  allowed(): Promise<boolean>;
  locate(how: { precise: boolean; maxAgeMs: number; timeoutMs: number }): Promise<SharedPosition>;
}

/** Ob der Mensch die Freigabe auf diesem Gerät eingeschaltet hat. Der Standort selbst wird nie gespeichert. */
export interface ChatPlaceStore {
  read(): boolean;
  write(on: boolean): void;
}

export interface ChatPlaceState {
  /** `explain`: Vor dem ersten Einschalten steht da, wohin der Standort geht. */
  phase: "off" | "explain" | "locating" | "on" | "problem";
  problem: ChatPlaceProblem | null;
  /** Genauigkeit der letzten Messung in Metern. */
  accuracyM: number | null;
}

export interface ChatPlace {
  state(): ChatPlaceState;
  subscribe(listener: (state: ChatPlaceState) => void): () => void;
  /** Die Stecknadel: ein, aus oder erst die Erklärung. */
  toggle(): void;
  accept(): void;
  dismiss(): void;
  /** Schon beim Tippen messen, damit das Absenden nicht wartet. */
  warm(): void;
  /**
   * Der Standort zu einer Frage: `null`, wenn die Freigabe aus ist (der Hub vergisst dann auch den alten), `undefined`, wenn
   * gerade keiner zu bekommen ist. Hält das Absenden höchstens {@link SEND_WAIT_MS} auf, beim ersten Mal {@link FIRST_WAIT_MS}, und wirft nie.
   */
  forQuestion(): Promise<SharedPosition | null | undefined>;
}

/** So frisch braucht es keine neue Messung. */
const FRESH_MS = 30_000;
/** Drinnen kommt manchmal minutenlang nichts Neues; ein so alter Standort ist zu Fuß noch brauchbar. */
const STALE_MS = 10 * 60_000;
export const SEND_WAIT_MS = 3500;
/** Gerade erst eingeschaltet: Dann ist die Frage meist die nach der Nähe und wartet eher etwas, als ohne Standort zu gehen. */
export const FIRST_WAIT_MS = 8000;
const PRECISE_MS = 12_000;
const COARSE_MS = 8000;

const problemOf = (error: unknown): ChatPlaceProblem => (error === "denied" || error === "timeout" || error === "insecure" ? error : "unavailable");

export function createChatPlace({ locator, store, now }: { locator: ChatLocatorPort; store: ChatPlaceStore; now: () => number }): ChatPlace {
  const listeners = new Set<(state: ChatPlaceState) => void>();
  let state: ChatPlaceState = { phase: store.read() ? "on" : "off", problem: null, accuracyM: null };
  let last: { position: SharedPosition; at: number } | null = null;
  let running: Promise<void> | null = null;

  const set = (patch: Partial<ChatPlaceState>): void => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  };
  const sharing = (): boolean => state.phase === "on" || state.phase === "locating" || state.phase === "problem";
  const recent = (maxMs: number): SharedPosition | undefined => (last && now() - last.at <= maxMs ? last.position : undefined);

  const measure = async (): Promise<void> => {
    const unusable = locator.unusable();
    if (unusable) return set({ phase: "problem", problem: unusable });
    if (!last) set({ phase: "locating", problem: null });
    const keep = (position: SharedPosition): void => {
      last = { position, at: now() };
      if (sharing()) set({ phase: "on", problem: null, accuracyM: Math.round(position.accuracyM) });
    };
    try {
      keep(await locator.locate({ precise: true, maxAgeMs: FRESH_MS, timeoutMs: PRECISE_MS }));
    } catch (first) {
      if (first === "denied") {
        last = null;
        if (sharing()) set({ phase: "problem", problem: "denied" });
        return;
      }
      // Kein Satellit, zum Beispiel drinnen: Funkzelle und WLAN wissen es ungefähr.
      try {
        keep(await locator.locate({ precise: false, maxAgeMs: STALE_MS, timeoutMs: COARSE_MS }));
      } catch (second) {
        if (sharing() && !recent(STALE_MS)) set({ phase: "problem", problem: problemOf(second) });
      }
    }
  };
  const refresh = (): Promise<void> => {
    running ??= measure().finally(() => { running = null; });
    return running;
  };
  const switchOn = (): void => {
    store.write(true);
    set({ phase: "locating", problem: null });
    void refresh();
  };
  const switchOff = (): void => {
    store.write(false);
    last = null;
    set({ phase: "off", problem: null, accuracyM: null });
  };

  // Nach dem Neuladen gleich messen, aber nie ungefragt eine Nachfrage des Geräts auslösen.
  if (sharing()) void locator.allowed().then((allowed) => { if (allowed && sharing()) void refresh(); }, () => undefined);

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toggle: () => {
      if (state.phase === "problem") switchOn();
      else if (sharing()) switchOff();
      else set({ phase: state.phase === "explain" ? "off" : "explain" });
    },
    accept: switchOn,
    dismiss: () => {
      if (sharing()) switchOff();
      else set({ phase: "off" });
    },
    warm: () => {
      if (sharing() && state.problem !== "denied" && !recent(FRESH_MS)) void refresh();
    },
    forQuestion: async () => {
      if (!sharing()) return null;
      if (state.problem === "denied" || state.problem === "insecure") return undefined;
      if (!recent(FRESH_MS)) await Promise.race([refresh(), new Promise<void>((done) => setTimeout(done, state.phase === "locating" ? FIRST_WAIT_MS : SEND_WAIT_MS))]);
      // Während des Wartens ausgeschaltet heißt aus.
      return sharing() ? recent(STALE_MS) : null;
    },
  };
}
