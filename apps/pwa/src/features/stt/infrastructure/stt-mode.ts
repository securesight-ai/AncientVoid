/** Gespeicherte Wahl der Spracheingabe je Gerät (ADR-0094); die Entscheidung steht in application/mode.ts. */
import type { SttModus } from "../application/mode.ts";

const SCHLUESSEL = "ancientvoid.stt-modus.v1";
const ERLAUBT: readonly SttModus[] = ["auto", "lokal", "browser"] as const;

const listeners = new Set<() => void>();

/** P101 T101.12: Modul-lokal statt window-Event. */
export function subscribeSttModus(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function speicher(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    if (!s) return null;
    s.getItem(SCHLUESSEL);
    return s;
  } catch {
    return null; // Privacy-Modus / gesperrter Speicher: laeuft ohne Merken weiter.
  }
}

function verteile(): void {
  for (const fn of listeners) fn();
}

export function liesstModus(): SttModus {
  const s = speicher();
  if (!s) return "auto";
  let rohwert: string | null = null;
  try {
    rohwert = s.getItem(SCHLUESSEL);
  } catch {
    return "auto";
  }
  return (ERLAUBT as readonly string[]).includes(rohwert ?? "") ? (rohwert as SttModus) : "auto";
}

/** Setzt die Wahl und gibt zurueck, was tatsaechlich gilt (ohne Speicher: "auto"). */
export function setzeModus(modus: SttModus): SttModus {
  const s = speicher();
  if (!s || !(ERLAUBT as readonly string[]).includes(modus)) return liesstModus();
  try {
    s.setItem(SCHLUESSEL, modus);
  } catch {
    return "auto";
  }
  verteile();
  return modus;
}
