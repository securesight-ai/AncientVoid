/** ADR-0032/0084: die Sätze zu Token-Zahlen und Kontextfüllung; Messung in `domain/run-stats.ts`. */
import { fmtNumber } from "../../../shared/i18n/format.ts";
import type { TurnStats } from "../domain/run-stats.ts";
import { tSession } from "../i18n.ts";

const fmt = { format: (n: number) => fmtNumber(n) };

/** One honest sentence about the context window (ADR-0032): a percentage
 * and the free room only from two real numbers; a missing number is said,
 * not hidden (fail loud). */
export function contextText(fill: number | null, windowTokens: number | null): string {
  if (fill === null) return "Kontext unbekannt";
  if (windowTokens === null || windowTokens <= 0) return `Kontext ${fmt.format(fill)} Tokens · Fenstergröße unbekannt`;
  const pct = Math.round((fill / windowTokens) * 100);
  return `Kontext ${pct} % · frei ${fmt.format(Math.max(0, windowTokens - fill))} von ${fmt.format(windowTokens)}`;
}

/** The session's token sums, each named after what it means (ADR-0084): what the
 * model wrote vs. what its calls were fed. A missing number is absent, not 0. */
export function tokenParts(totals: { generated: number | null; processed: number | null; estimated: boolean }): string[] {
  const parts: string[] = [];
  if (totals.generated !== null) parts.push(tSession("session.tokens_generated_phrase", { n: fmt.format(totals.generated) }));
  if (totals.processed !== null)
    parts.push(`${tSession("session.tokens_processed_phrase", { n: compactTokens(totals.processed) })}${totals.estimated ? tSession("session.tokens_estimated_suffix") : ""}`);
  return parts;
}

/** Die Zug-Zeile unter einem abgeschlossenen Zug: beide Zahlen nennen sich selbst
 * (ADR-0084). Ohne gemeldete Ausgabe bleibt nur „verarbeitet“ stehen. */
export function turnStatsText(turnNo: number, turns: readonly TurnStats[]): string {
  const tokens = turns.reduce((s, t) => s + t.tokens, 0);
  const generated = turns.reduce<number | null>((s, t) => (t.generated === null ? s : (s ?? 0) + t.generated), null);
  const fill = turns[turns.length - 1]?.contextTokens ?? null;
  const nums = generated === null ? `${fmt.format(tokens)} verarbeitet` : `${fmt.format(generated)} Tokens erzeugt · ${compactTokens(tokens)} verarbeitet`;
  return `Zug ${turnNo}: ${nums}${fill !== null ? ` · Kontext ${fmt.format(fill)}` : ""}`;
}

/** Schmale Handyzeile: ab einer Million „272,6 Mio“ statt „272.613.546“. */
export function compactTokens(n: number): string {
  if (Math.abs(n) < 1_000_000) return fmt.format(n);
  return `${fmtNumber(n / 1_000_000, { maximumFractionDigits: 1 })} ${tSession("session.mio")}`;
}
