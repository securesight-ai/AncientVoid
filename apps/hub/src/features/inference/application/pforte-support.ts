/**
 * EPIC-P112 T112.38 — Typen und Hilfen der Pforte.
 * Aus `pforte.ts` herausgezogen (N11 / max-lines).
 */
import type {
  InferenceGateEngine,
  InferenceGateZustand,
  InferencePriorität,
  InferencePforteEvent,
} from "@ancientvoid/contracts";

export interface PforteGesuch {
  /** Modellangabe (`strata/…`) oder Basis-URL; daran wird der Endpoint erkannt. */
  readonly endpoint: string;
  readonly inhaber: string;
  readonly priorität: InferencePriorität;
  /** Kurzer Grund für die Akte ("Zug", "Titel", "Gatekeeper"). */
  readonly warum: string;
  /** Erwartete Prompt-Größe; null = unbekannt (dann kein Budget-Block). */
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

interface PforteEreignis {
  readonly art: InferencePforteEvent;
  readonly endpoint: string;
  readonly inhaber: string;
  readonly warum: string;
  readonly grund?: string;
  readonly wartetMs?: number;
}

export interface Pforte {
  /** Lässt `fn` nur auf einem freien Platz laufen; lehnt sichtbar ab, sonst nie. */
  durchlassen<T>(gesuch: PforteGesuch, fn: () => Promise<T>): Promise<T>;
  /** Wäre der Platz jetzt (oder für den Inhaber des Leases) frei? */
  frei(endpoint: string, inhaber: string): boolean;
  /** Platz fest belegen — für Züge, die länger laufen als ein Funktionsaufruf. */
  reservieren(gesuch: PforteGesuch): boolean;
  /** Belegung aufgeben; der Lease hält den Platz danach für denselben Inhaber frei. */
  freigeben(endpoint: string, inhaber: string): void;
  zustand(endpoint: string): InferenceGateZustand | null;
  /** Alle Endpointe mit Pforte (für Statusseiten). */
  abgedeckte(): string[];
  /** Zu welchem Pforten-Eintrag ein Modell/eine URL gehört (für Zuordnungen). */
  schluessel(endpoint: string): string | null;
  /** Wartende Sitzungen eines Endpoints — für die Frage "wer wartet auf Strata?" */
  wartendeFuer(endpoint: string): string[];
  /** Callback, damit der Hub Sitzungen wecken kann, wenn ein Platz frei wird. */
  setzeWeckruf(fn: ((endpoint: string, inhaber: string) => void) | null): void;
}

export interface Wartend {
  readonly gesuch: PforteGesuch;
  readonly angemeldet: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** Die Zahl passt nicht ins Kontextbudget — das ist kein normales Warten. */
  amBudgetGescheitert: boolean;
  abbrechen: (grund: string) => void;
  einlassen: () => void;
}

export interface Platz {
  readonly gesuch: PforteGesuch;
  readonly seit: number;
}

export interface Ende {
  readonly schlussel: string;
  readonly reg: InferenceGateEngine;
  readonly plaetze: Platz[];
  /** Wartende, bereits nach Priorität sortiert. */
  readonly wartende: Wartend[];
  /** Token, die ein Inhaber im KV hält — bleiben bis der Lease abläuft. */
  readonly gehalten: Map<string, number>;
  leaseInhaber: string | null;
  leaseBis: number;
  leaseTimer: ReturnType<typeof setTimeout> | null;
}

export interface PforteOptionen {
  onEreignis?: (e: PforteEreignis) => void;
  now?: () => number;
}

export const zahl = (v: number | null | undefined): number => (v == null || !Number.isFinite(v) ? 0 : v);

/** Eintrag finden: erst Provider-Teil der Modellangabe, dann URL-Präfix. */
export function regelfuer(regeln: readonly InferenceGateEngine[], endpoint: string): InferenceGateEngine | null {
  const provider = endpoint.includes("/") ? endpoint.slice(0, endpoint.indexOf("/")) : endpoint;
  for (const e of regeln) {
    if (e.provider && e.provider === provider) return e;
  }
  for (const e of regeln) {
    if (e.url && (endpoint === e.url || endpoint.startsWith(e.url))) return e;
  }
  return null;
}

/** Einordnung: interaktiv vor hintergrund, sonst Ankunftsreihenfolge. */
export function einreihen(schlange: Wartend[], neuer: Wartend): void {
  const idx = schlange.findIndex(
    (w) => w.gesuch.priorität === "hintergrund" && neuer.gesuch.priorität === "interaktiv",
  );
  if (idx < 0) schlange.push(neuer);
  else schlange.splice(idx, 0, neuer);
}
