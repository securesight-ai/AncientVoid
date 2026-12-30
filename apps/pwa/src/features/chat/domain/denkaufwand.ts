import { defaultEffortOf, effortsFor } from "@ancientvoid/contracts";

/**
 * Der Denkaufwand (ADAS-Regel ADR-0158) in der Chat-Fläche.
 *
 * Angeboten wird nur, was das laufende Modell nachweislich kann — die Stufen kommen aus dem
 * Adapterkatalog, nicht aus einer Liste, die jemand getippt hat. Gibt der Katalog nichts her,
 * gibt es keine Auswahl: eine Stufe, die nirgends ankommt, wäre eine Einladung zu täuschen.
 */
export interface StufigesModell {
  id: string;
  efforts?: readonly string[];
  defaultEffort?: string;
}

/** Die Stufen dieses Modells; die bereits gewählte bleibt sichtbar, auch wenn der Katalog sie nicht nennt. */
function angebot(modelle: readonly StufigesModell[], model: string | null, gewaehlt: string | null): string[] {
  const stufen = effortsFor(modelle, model);
  if (gewaehlt !== null && gewaehlt !== "" && !stufen.includes(gewaehlt)) stufen.push(gewaehlt);
  return stufen;
}

/** Was die Auswahl am Eingabefeld zeigt; `levels` leer = keine Auswahl. */
export interface EffortChoice {
  levels: string[];
  /** Gewählte Stufe dieses Gesprächs; null = Standard des Modells. */
  current: string | null;
  standard: string | null;
}

export function effortChoice(modelle: readonly StufigesModell[], model: string | null, gewaehlt: string | null): EffortChoice {
  return { levels: angebot(modelle, model, gewaehlt), current: gewaehlt || null, standard: defaultEffortOf(modelle, model) ?? null };
}
