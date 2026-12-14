import { contextFillOf, contextMetadataOf, invalidatesContextFill, updateContextMetadata, type ContextMetadata } from "@ancientvoid/contracts";
import type { SessionEvent } from "./session-event.ts";

/**
 * ADR-0032: token numbers per turn and the context fill, both read from
 * the event stream. `tokensEst` is summed per turn, and context fill follows
 * the latest usable measurement until a native reset invalidates it.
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

export function turnTokenStats(events: readonly SessionEvent[]): SessionTokenStats {
  const turns: TurnStats[] = [];
  let tokens = 0;
  let generated: number | null = null;
  let context: number | null = null;
  let lastContext: number | null = null;
  for (const e of events) {
    if (typeof e.tokensEst === "number") tokens += e.tokensEst;
    const out = usageOutput(e);
    if (out !== null) generated = (generated ?? 0) + out;
    const input = contextFillOf(e.payload);
    // Auch laufend: der Balken zeigt die letzte gemeldete Füllung, nicht
    // erst ab dem ersten beendeten Zug (sonst „unbekannt" mitten im Zug,
    // obwohl der Provider Zahlen geschickt hat).
    if (input !== undefined) {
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
function usageOutput(e: SessionEvent): number | null {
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

/** Was die Füllung aus den Journal-Summen braucht. */
export interface ContextTotals {
  contextFill: number | null;
  contextMetadata?: ContextMetadata | null;
  lastSeq: number;
}

/** Start with the journal snapshot, then apply measurements that arrived over the live tail. */
export function sessionContext(events: readonly SessionEvent[], totals: ContextTotals | null) {
  let fill = totals?.contextFill ?? null;
  let metadata = totals?.contextMetadata ?? null;
  for (const event of events) {
    if (totals?.contextMetadata !== undefined && event.seq <= totals.lastSeq) continue;
    const update = contextMetadataOf(event.payload);
    if (update) {
      if (invalidatesContextFill(event.payload, update, metadata)) fill = null;
      metadata = updateContextMetadata(metadata, update);
    }
    const sample = contextFillOf(event.payload);
    if (sample !== undefined) fill = sample;
  }
  return { fill, metadata };
}

export function contextLevel(fill: number | null, windowTokens: number | null): "ok" | "warn" | "err" | null {
  if (fill === null || windowTokens === null || windowTokens <= 0) return null;
  const pct = fill / windowTokens;
  if (pct >= 0.7) return "err";
  if (pct >= 0.5) return "warn";
  return "ok";
}
