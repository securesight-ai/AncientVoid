import type { NormalizedEvent, TurnMetric } from "@ancientvoid/contracts";

interface Identity {
  sessionId: string;
  adapter: string;
  model: string | null;
}

/**
 * EPIC-P117 T117.16 (ADR-0155 §6): size in UTF-8 bytes of a text the store offloaded to a blob (K5),
 * by blobRef — null = not readable, which makes the turn's byte count unknown instead of guessed.
 */
export type OffloadedTextSize = (blobRef: string) => number | null;

const isTurnEnd = (e: NormalizedEvent): boolean => e.type === "system" && (e.payload as { kind?: unknown }).kind === "session.turn_end";

const utf8 = (text: string): number => Buffer.byteLength(text, "utf8");
const textOf = (e: NormalizedEvent): string | undefined => {
  const text = (e.payload as { text?: unknown }).text;
  return typeof text === "string" ? text : undefined;
};
/** The prompt the hub delivered and the answers of the turn — the only text that crosses the wire as text. */
const isTransferredText = (e: NormalizedEvent): boolean => (e.type === "user" && e.payload.kind === "session.prompt") || e.type === "assistant";

/** The hub's durable choice for the session: the start and every configuration name it. */
const isDurableChoice = (kind: unknown): boolean => kind === "session.created" || kind === "session.configured";

/** A result mirrored back to the source is a back-reference: the target counted it, so it carries no usage of the source. */
const isBackReference = (e: NormalizedEvent): boolean => e.type === "system" && typeof e.payload.kind === "string" && e.payload.kind.startsWith("session.second_opinion");

/** Adapter events that name a model without reporting the one that runs. */
const NOT_A_MODEL_REPORT: ReadonlySet<string> = new Set(["acp.model_unavailable", "claude.turn_model"]);

/**
 * What the adapter reports about the model it runs: `payload.model` of a system event that is not the hub's
 * own statement (`kind: "session.*"` carries the choice there). Claude's init line has no kind.
 */
function reportedModel(e: NormalizedEvent): string | null {
  if (e.type !== "system") return null;
  const { kind, subtype, model } = e.payload as { kind?: unknown; subtype?: unknown; model?: unknown };
  if (typeof model !== "string" || model.length === 0) return null;
  if (typeof kind === "string") return kind.startsWith("session.") || NOT_A_MODEL_REPORT.has(kind) ? null : model;
  return subtype === "init" ? model : null;
}

/**
 * A turn runs from the first event after the previous `session.turn_end` to its own `session.turn_end`.
 * Model, its source and transferred bytes come from the journal alone: a later switch of the session's
 * model never renames an earlier turn (ADR-0155 §6).
 */
export function deriveTurnMetrics(events: readonly NormalizedEvent[], who: Identity, offloadedTextSize?: OffloadedTextSize): TurnMetric[] {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  const turns: TurnMetric[] = [];
  let first: NormalizedEvent | undefined;
  let count = 0;
  let tools = 0;
  let tokens: number | null = null;
  let source: "native" | "estimated" | null = null;
  let cost: number | null = null;
  let failed = false;
  let durable: { known: boolean; model: string | null } = { known: false, model: null };
  let chosen: string | undefined;
  let reported: string | undefined;
  let bytes: number | null = null;
  let bytesUnknown = false;
  for (const e of sorted) {
    if (isTurnEnd(e)) {
      if (first) {
        const started = Date.parse(first.ts);
        const ended = Date.parse(e.ts);
        if (Number.isFinite(started) && Number.isFinite(ended)) {
          const code = (e.payload as { code?: unknown }).code;
          // The adapter's report wins over what was asked for; without any statement the caller's choice stands in.
          const model = reported ?? chosen ?? (durable.known ? durable.model : who.model) ?? null;
          turns.push({
            sessionId: who.sessionId,
            turn: turns.length + 1,
            adapter: who.adapter,
            model,
            modelSource: reported !== undefined ? "reported" : model !== null ? "requested" : "unknown",
            startedAt: first.ts,
            endedAt: e.ts,
            durationMs: Math.max(0, ended - started),
            tokens,
            tokensSource: source,
            costUsd: cost,
            bytes: bytesUnknown ? null : bytes,
            events: count,
            toolCalls: tools,
            outcome: failed || e.payload.reason === "interrupted" || e.payload.reason === "error" || (typeof code === "number" && code !== 0) ? "error" : "ok",
          });
        }
      }
      first = undefined;
      count = 0;
      tools = 0;
      tokens = null;
      source = null;
      cost = null;
      failed = false;
      chosen = undefined;
      reported = undefined;
      bytes = null;
      bytesUnknown = false;
      continue;
    }
    first ??= e;
    count++;
    if (e.type === "tool_use") tools++;
    if (e.type === "error") failed = true;
    if (!isBackReference(e)) {
      if (typeof e.tokensEst === "number") {
        tokens = (tokens ?? 0) + e.tokensEst;
        // estimated wins: one estimated event makes the sum an estimate.
        source = e.tokensSource === "estimated" || source === "estimated" ? "estimated" : "native";
      }
      if (typeof e.costUsd === "number") cost = (cost ?? 0) + e.costUsd;
    }
    if (e.type === "system") {
      const { kind } = e.payload;
      if (isDurableChoice(kind) && "model" in e.payload) {
        durable = { known: true, model: typeof e.payload.model === "string" ? e.payload.model : null };
      } else if (kind === "session.turn_model" && typeof e.payload.model === "string") {
        chosen = e.payload.model;
      } else if (kind === "session.steer" && e.payload.steerKind === "prompt" && typeof e.payload.model === "string") {
        // The echo of a one-turn choice: accepted confirms it, failed takes it back (nothing was sent).
        if (e.payload.ok === true) chosen = e.payload.model;
        else if (chosen === e.payload.model) chosen = undefined;
      } else {
        const reportedNow = reportedModel(e);
        if (reportedNow !== null) reported = reportedNow;
      }
    }
    if (isTransferredText(e)) {
      const text = textOf(e);
      if (text !== undefined) bytes = (bytes ?? 0) + utf8(text);
      else if (e.payload.truncated === true && typeof e.blobRef === "string") {
        const size = offloadedTextSize?.(e.blobRef);
        if (size === null || size === undefined) bytesUnknown = true;
        else bytes = (bytes ?? 0) + size;
      }
    }
  }
  return turns;
}
