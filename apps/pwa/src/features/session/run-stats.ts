import { fmtNumber, fmtTime, fmtDateTime } from "../../shared/i18n/format.ts";
import { t } from "../../shared/i18n/index.ts";
import { contextMetadataOf, createContextUsageReader, invalidatesContextFill, updateContextMetadata } from "@ancientvoid/contracts";
import type { SessionTokenTotals } from "../../shared/api.ts";
import type { NormalizedEvent } from "../../shared/ws.ts";

/**
 * ADR-0032: token numbers per turn and the context fill, both read from
 * the event stream — `tokensEst` summed per turn, the context fill is the
 * last `payload.usage.input` a turn saw (the request carries the whole
 * history, so its input IS how full the window was).
 */
export interface TurnStats {
  /** Seq of the turn's `session.turn_end`. */
  endSeq: number;
  /** Summed tokensEst of the turn — what the calls were *fed* (ADR-0084). */
  tokens: number;
  /** Summed output tokens the model *wrote* in the turn; null = never reported. */
  generated: number | null;
  /** Last reported context fill of the turn, in tokens. */
  contextTokens: number | null;
}

export interface SessionTokenStats {
  turns: TurnStats[];
  lastContextTokens: number | null;
}

export function turnTokenStats(events: readonly NormalizedEvent[]): SessionTokenStats {
  const turns: TurnStats[] = [];
  let tokens = 0;
  let generated: number | null = null;
  let context: number | null = null;
  let lastContext: number | null = null;
  const readContext = createContextUsageReader();
  for (const e of events) {
    if (typeof e.tokensEst === "number") tokens += e.tokensEst;
    const out = usageOutput(e);
    if (out !== null) generated = (generated ?? 0) + out;
    const input = readContext(e.payload);
    // Auch laufend: der Balken zeigt die letzte gemeldete Füllung, nicht
    // erst ab dem ersten beendeten Zug (sonst „unbekannt" mitten im Zug,
    // obwohl der Provider Zahlen geschickt hat).
    if (input !== null) {
      context = input;
      lastContext = input;
    }
    if (e.type === "system" && (e.payload as { kind?: unknown }).kind === "session.turn_end") {
      turns.push({ endSeq: e.seq, tokens, generated, contextTokens: context });
      tokens = 0;
      generated = null;
    }
  }
  return { turns, lastContextTokens: lastContext };
}

/** Ausgabe-Tokens desselben Musters: claude/cursor `output_tokens`, codex
 * `outputTokens` plus Reasoning-Anteil (Denken ist erzeugter Text, ADR-0084). */
function usageOutput(e: NormalizedEvent): number | null {
  const usage = (e.payload as { usage?: unknown } | undefined)?.usage;
  if (!usage || typeof usage !== "object") return null;
  const u = usage as Record<string, unknown>;
  const one = (...keys: string[]): number | null => {
    for (const k of keys) if (typeof u[k] === "number" && Number.isFinite(u[k] as number)) return u[k] as number;
    return null;
  };
  const plain = one("output", "outputTokens", "output_tokens");
  const reasoning = one("reasoningOutput", "reasoningOutputTokens", "reasoning_output_tokens");
  if (plain === null && reasoning === null) return null;
  return (plain ?? 0) + (reasoning ?? 0);
}

/** Turns that closed between two visible events — the row a filtered list
 * (Chat hides session.turn_end) still needs under the turn's last row. */
export function turnsClosedBetween(turns: readonly TurnStats[], prevSeq: number, nextSeq: number | null): TurnStats[] {
  return turns.filter((t) => t.endSeq > prevSeq && (nextSeq === null || t.endSeq < nextSeq));
}

/** Start with the journal snapshot, then apply measurements that arrived over the live tail. */
export function sessionContext(events: readonly NormalizedEvent[], totals: SessionTokenTotals | null) {
  let fill = totals?.contextFill ?? null;
  let metadata = totals?.contextMetadata ?? null;
  const read = createContextUsageReader();
  for (const event of events) {
    const sample = read(event.payload);
    if (totals?.contextMetadata !== undefined && event.seq <= totals.lastSeq) continue;
    const update = contextMetadataOf(event.payload);
    if (update) {
      if (invalidatesContextFill(event.payload, update, metadata)) fill = null;
      metadata = updateContextMetadata(metadata, update);
    }
    if (sample !== null) fill = sample;
  }
  return { fill, metadata };
}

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
  if (totals.generated !== null) parts.push(t("session.tokens_generated_phrase", { n: fmt.format(totals.generated) }));
  if (totals.processed !== null)
    parts.push(`${t("session.tokens_processed_phrase", { n: compactTokens(totals.processed) })}${totals.estimated ? t("session.tokens_estimated_suffix") : ""}`);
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
  return `${fmtNumber(n / 1_000_000, { maximumFractionDigits: 1 })} ${t("session.mio")}`;
}

export function contextLevel(fill: number | null, windowTokens: number | null): "ok" | "warn" | "err" | null {
  if (fill === null || windowTokens === null || windowTokens <= 0) return null;
  const pct = fill / windowTokens;
  if (pct >= 0.7) return "err";
  if (pct >= 0.5) return "warn";
  return "ok";
}
