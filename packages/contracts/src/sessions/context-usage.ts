/** These reports add up several model requests (a turn, or a whole thread). They
 * count tokens, they never say how full the window is. */
const USAGE_SUMS = new Set<unknown>(["acp.turn_end", "claude.result", "codex.turn_complete", "cursor.result"]);

/** A successful native compaction: the measurement before it no longer holds. */
function discardsContextFill(payload: Readonly<Record<string, unknown>>): boolean {
  switch (payload.kind) {
    case "codex.compaction_end":
      return true;
    case "acp.compaction_end":
    case "claude.compaction_end":
      return payload.success !== false;
    case "pi.compaction_end":
    case "pi.auto_compaction_end":
      return payload.success !== false && payload.aborted !== true && !payload.errorMessage && !payload.finalError;
    case "pi.context":
      return payload.contextInputTokens === null;
    default:
      return false;
  }
}

/** ADR-0135: the context fill one event reports. A number is a measurement of the
 * active window, null discards the prior one, undefined leaves it intact. */
export function contextFillOf(payload: Readonly<Record<string, unknown>>): number | null | undefined {
  if (discardsContextFill(payload)) return null;
  const exact = payload.contextInputTokens;
  if (typeof exact === "number" && Number.isSafeInteger(exact) && exact >= 0) return exact;
  if (USAGE_SUMS.has(payload.kind) || typeof payload.usage !== "object" || payload.usage === null) return undefined;
  const usage = payload.usage as Record<string, unknown>;
  const input = usage.input ?? usage.inputTokens ?? usage.input_tokens;
  // A request always carries input; 0 comes from an aborted reply.
  return typeof input === "number" && Number.isSafeInteger(input) && input > 0 ? input : undefined;
}

export interface ContextMetadata {
  model: string | null;
  windowTokens: number | null;
  maxOutputTokens: number | null;
}

const positiveTokens = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

/** Model selection can supersede a prior window even when the new size is unknown. */
function isContextModelSelection(payload: Readonly<Record<string, unknown>>): boolean {
  return payload.kind === "acp.model" || payload.kind === "opencode.model" ||
    payload.kind === "pi.model" || payload.kind === "cursor.model";
}

export function contextMetadataOf(payload: Readonly<Record<string, unknown>>): ContextMetadata | null {
  const windowTokens = positiveTokens(payload.contextWindowTokens);
  const selected = isContextModelSelection(payload);
  if (!selected && payload.kind !== "acp.context" && payload.kind !== "pi.context" &&
      !(payload.kind === "codex.token_usage" && windowTokens !== null) &&
      !(payload.kind === "claude.result" && typeof payload.model === "string")) return null;
  return {
    model: typeof payload.model === "string" && payload.model ? payload.model : null,
    windowTokens,
    maxOutputTokens: positiveTokens(payload.maxOutputTokens),
  };
}

/** Preserve a named model when a native usage update only reports its measurements. */
export function updateContextMetadata(previous: ContextMetadata | null, update: ContextMetadata): ContextMetadata {
  return {
    ...update,
    model: update.model ?? previous?.model ?? null,
    maxOutputTokens: update.maxOutputTokens ?? (update.model === null ? previous?.maxOutputTokens ?? null : null),
  };
}

/** A model change invalidates the previous model's measurement. */
export function invalidatesContextFill(payload: Readonly<Record<string, unknown>>, next: ContextMetadata, previous: ContextMetadata | null): boolean {
  return isContextModelSelection(payload) && next.model !== null && next.model !== previous?.model;
}
