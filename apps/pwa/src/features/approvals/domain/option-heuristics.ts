/**
 * P101 T101.13 — Kopie aus features/nyx (kein Feature→Feature-Import).
 * Vorauswahl / Ja-Nein: nur Darstellung, gesendet wird erst auf Tipp (PRD §8.5).
 */

export function recommendedOption(options: readonly { label: string }[]): string | null {
  return options.find((o) => /\((recommended|empfohlen)\)/i.test(o.label))?.label ?? null;
}

/** Ja/Nein-Frage: genau zwei Optionen, Ja und Nein (de/en) — dann genügt ein Tipp. */
export function isYesNo(options: readonly { label: string }[]): boolean {
  if (options.length !== 2) return false;
  const norm = options.map((o) => o.label.trim().toLowerCase().replace(/[.!]$/, ""));
  return norm.some((l) => l === "ja" || l === "yes") && norm.some((l) => l === "nein" || l === "no");
}
