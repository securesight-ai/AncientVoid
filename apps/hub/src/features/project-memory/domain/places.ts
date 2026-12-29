/**
 * ADR-0187: wo Stand, Versuche und Entscheidungen eines Projekts liegen. Führt das Projekt einen Ort im Repo, gilt der;
 * sonst liegt er im verwalteten Bereich des Hubs mit demselben Aufbau, damit `sim_index.py` dort unverändert läuft.
 * Anleitungen (Skills) fehlen hier mit Absicht: ein Harness lädt sie nur aus dem Projekt oder global.
 */
export type PlaceKind = "progress" | "sim" | "adr";

/** Reihenfolge = Vorrang. Die ADR-Ordner sind die, die `sim_index.py` kennt. */
const PLACE_CANDIDATES: Readonly<Record<PlaceKind, readonly string[]>> = {
  progress: ["PROGRESS.md", "docs/PROGRESS.md"],
  sim: ["sim"],
  adr: ["docs/adr", "docs/adrs", "docs/decisions", "docs/architecture/decisions", "doc/adr", "adr"],
};

/** Aufbau im verwalteten Bereich, relativ zu seinem Ordner. */
const MANAGED_LAYOUT: Readonly<Record<PlaceKind, string>> = { progress: "PROGRESS.md", sim: "sim", adr: "docs/adr" };

export const PLACE_KINDS: readonly PlaceKind[] = ["progress", "sim", "adr"];

export interface ChosenPlace {
  /** Relativ zum Projekt (im Repo) bzw. zum verwalteten Ordner. */
  rel: string;
  inRepo: boolean;
}

/**
 * `inRepo(rel)`: gibt es den Pfad im Projekt? `ownLoop`: das Projekt führt eine eigene `docs/learning-loop.md` — dann hat es
 * über seine Orte selbst entschieden, und der Hub nennt die Namen im Repo, auch wenn sie noch fehlen.
 */
export function choosePlaces(inRepo: (rel: string) => boolean, ownLoop: boolean): Record<PlaceKind, ChosenPlace> {
  const pick = (kind: PlaceKind): ChosenPlace => {
    const found = PLACE_CANDIDATES[kind].find((rel) => inRepo(rel));
    if (found) return { rel: found, inRepo: true };
    return ownLoop ? { rel: PLACE_CANDIDATES[kind][0] ?? MANAGED_LAYOUT[kind], inRepo: true } : { rel: MANAGED_LAYOUT[kind], inRepo: false };
  };
  return { progress: pick("progress"), sim: pick("sim"), adr: pick("adr") };
}
