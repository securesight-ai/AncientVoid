/** ADR-0099: a per-request context report outranks the cumulative usage of
 * the same turn. Older adapters still expose their input count as a fallback. */
export function createContextUsageReader(): (payload: Readonly<Record<string, unknown>>) => number | null {
  let precise = false;
  return (payload) => {
    if (typeof payload.contextInputTokens === "number" && Number.isSafeInteger(payload.contextInputTokens) && payload.contextInputTokens >= 0) {
      precise = true;
      return payload.contextInputTokens;
    }
    if (payload.kind === "claude.result" || payload.kind === "acp.turn_end") {
      const hadReport = precise;
      precise = false;
      if (hadReport) return null;
    }
    if (typeof payload.usage !== "object" || payload.usage === null) return null;
    const usage = payload.usage as Record<string, unknown>;
    const input = usage.input ?? usage.inputTokens ?? usage.input_tokens;
    return typeof input === "number" && Number.isFinite(input) ? input : null;
  };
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

/** A native reset means the previous fill no longer describes the active context. */
export function invalidatesContextFill(payload: Readonly<Record<string, unknown>>, next: ContextMetadata, previous: ContextMetadata | null): boolean {
  return (payload.kind === "pi.context" && payload.contextInputTokens === null) ||
    (isContextModelSelection(payload) && next.model !== null && next.model !== previous?.model);
}
