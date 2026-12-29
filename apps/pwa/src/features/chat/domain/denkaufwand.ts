import { effortsFor } from "@ancientvoid/contracts";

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
}

/** Die Stufen dieses Modells; die bereits gewählte bleibt sichtbar, auch wenn der Katalog sie nicht nennt. */
export function angebot(modelle: readonly StufigesModell[], model: string | null, gewaehlt: string | null): string[] {
  const stufen = effortsFor(modelle, model);
  if (gewaehlt !== null && gewaehlt !== "" && !stufen.includes(gewaehlt)) stufen.push(gewaehlt);
  return stufen;
}
