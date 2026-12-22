import { z } from "zod";

/** USD je 1 Mio. Token. `cacheRead` fehlt → Cache-Token zählen wie frische Eingabe. */
export const ModelPrice = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cacheRead: z.number().nonnegative().optional(),
  /** Tarif mit Spitzenzeit (DeepSeek): Preise × `factor` in den UTC-Stunden `hoursUtc` (je [von, bis)), nur Mo–Fr. */
  peak: z
    .object({
      factor: z.number().positive(),
      hoursUtc: z.array(z.tuple([z.number().int().min(0).max(24), z.number().int().min(0).max(24)])).min(1),
    })
    .optional(),
});
export type ModelPrice = z.infer<typeof ModelPrice>;

export interface TurnTokens {
  input?: number;
  output?: number;
  cacheRead?: number;
}

/** Der Preis des Modells: längster Schlüssel, der als Teilstring in `model` steckt (ohne Groß-/Kleinschreibung); `"*"` gilt für jedes Modell, auch ein unbekanntes. */
export function priceFor(pricing: Record<string, ModelPrice>, model: string | undefined): ModelPrice | null {
  const wanted = (model ?? "").toLowerCase();
  const key = Object.keys(pricing)
    .filter((k) => k === "*" || (wanted !== "" && wanted.includes(k.toLowerCase())))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : (pricing[key] ?? null);
}

function inPeak(price: ModelPrice, at: Date): boolean {
  if (!price.peak) return false;
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours();
  return price.peak.hoursUtc.some(([from, to]) => hour >= from && hour < to);
}

/** Kosten eines Zugs in USD, oder `null`, wenn Preis oder Token fehlen (nie eine geratene 0). */
export function turnCostUsd(price: ModelPrice | null, tokens: TurnTokens, at: Date): number | null {
  if (!price || (tokens.input === undefined && tokens.output === undefined)) return null;
  const cache = tokens.cacheRead ?? 0;
  const usd = ((tokens.input ?? 0) * price.input + cache * (price.cacheRead ?? price.input) + (tokens.output ?? 0) * price.output) / 1_000_000;
  return usd * (inPeak(price, at) ? price.peak!.factor : 1);
}
