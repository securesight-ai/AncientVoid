import { z } from "zod";

/**
 * EPIC-P102 T102.3 (ADR-0159): die beiden Antworten des lokalen Modell-Servers, in der Form, die
 * das Repo bereits liest (ADR-0078 und seine Nachträge): `/health` als JSON, `/metrics` ab
 * Halogen 0.18 als Prometheus-Exposition. Was nicht gemeldet ist, bleibt unbekannt — nie 0.
 */

/**
 * `/health`. Grün ist `status: "ok"`; `slots` ist die Zahl der Slots der Engine, `queued` die
 * Warteschlange. Die übrigen Felder werden übergangen.
 */
export const HalogenHealth = z.object({
  status: z.string().optional(),
  slots: z.number().int().nonnegative().optional(),
  queued: z.number().int().nonnegative().optional(),
});
export type HalogenHealth = z.infer<typeof HalogenHealth>;

/** Der Zähler der belegten Slots in `/metrics` (llama.cpp-Name, auch bei Halogen). */
export const BUSY_SLOTS_METRIC = "llamacpp:requests_processing";

/**
 * Belegte Slots aus der Prometheus-Exposition: genau ein Sample `llamacpp:requests_processing`.
 * Fehlt es oder ist es nicht eindeutig, bleibt die Belegung unbekannt (null) — nicht 0.
 */
export function readBusySlots(metrics: string): number | null {
  const werte: number[] = [];
  for (const rohzeile of metrics.split("\n")) {
    const zeile = rohzeile.trim();
    if (!zeile || zeile.startsWith("#")) continue;
    // `name{labels} wert` — den Wert vom letzten Leerzeichen an trennen, wie der Hub es auch liest.
    const ende = zeile.lastIndexOf(" ");
    const wert = Number(zeile.slice(ende + 1));
    if (ende < 1 || !Number.isFinite(wert)) continue;
    if (zeile.slice(0, ende).split("{")[0]!.trim() === BUSY_SLOTS_METRIC) werte.push(wert);
  }
  return werte.length === 1 ? werte[0]! : null;
}
