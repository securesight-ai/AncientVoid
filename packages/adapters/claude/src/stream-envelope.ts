/** Hüllen und Teilstücke, die `claude --include-partial-messages` neben den Texten sendet (gemessen 2.1.353). */
const KNOWN_ENVELOPES: ReadonlySet<string> = new Set(["message_start", "message_delta", "message_stop", "ping"]);
const KNOWN_DELTAS: ReadonlySet<string> = new Set(["input_json_delta", "signature_delta", "citations_delta"]);
const KNOWN_BLOCKS: ReadonlySet<string> = new Set(["tool_use", "server_tool_use", "redacted_thinking"]);

export function envelopeShape(line: Record<string, unknown>): { event?: string; part?: string } {
  const ev = line.event as { type?: unknown; delta?: { type?: unknown }; content_block?: { type?: unknown } } | undefined;
  const part = ev?.delta?.type ?? ev?.content_block?.type;
  return {
    ...(typeof ev?.type === "string" ? { event: ev.type.slice(0, 60) } : {}),
    ...(typeof part === "string" ? { part: part.slice(0, 60) } : {}),
  };
}

export function isKnownEnvelope(line: Record<string, unknown>): boolean {
  const { event, part } = envelopeShape(line);
  if (event === undefined) return false;
  if (KNOWN_ENVELOPES.has(event)) return true;
  if (event === "content_block_start") return part !== undefined && KNOWN_BLOCKS.has(part);
  if (event !== "content_block_delta" || part === undefined) return false;
  if (KNOWN_DELTAS.has(part)) return true;
  // Leeres Denk- oder Textstück: der Anbieter liefert den Text nicht (BUG-0046), der Block sagt es.
  const delta = (line.event as { delta: { text?: unknown; thinking?: unknown } }).delta;
  return (part === "thinking_delta" && delta.thinking === "") || (part === "text_delta" && delta.text === "");
}

/**
 * ADR-0083: claude's stream-json carries the provider's deltas inside
 * `stream_event` envelopes. Recognising them here (and returning `null` for
 * everything else) keeps the fail-loud envelope report for unknown shapes while
 * the adapter pumps the real text to `ctx.stream`.
 */
type ClaudeStreamKind = "assistant" | "thinking";
export interface ClaudeStreamPart {
  inner: "start" | "delta" | "stop";
  index: number;
  stream: ClaudeStreamKind;
  text: string;
}

export function claudeStreamDelta(line: Record<string, unknown>): ClaudeStreamPart | null {
  if (line.type !== "stream_event") return null;
  const ev = line.event as Record<string, unknown> | undefined;
  if (!ev || typeof ev.type !== "string") return null;
  const index = typeof ev.index === "number" ? ev.index : 0;
  if (ev.type === "content_block_start") {
    const block = ev.content_block as Record<string, unknown> | undefined;
    const bt = typeof block?.type === "string" ? block.type : "";
    if (bt !== "text" && bt !== "thinking") return null; // tool_use & co streamen hier nichts
    return { inner: "start", index, stream: bt === "thinking" ? "thinking" : "assistant", text: "" };
  }
  if (ev.type === "content_block_delta") {
    const d = ev.delta as Record<string, unknown> | undefined;
    const dt = typeof d?.type === "string" ? d.type : "";
    if (dt !== "text_delta" && dt !== "thinking_delta") return null; // input_json_delta: Werkzeug-Argumente
    const raw = dt === "thinking_delta" ? d!.thinking : d!.text;
    if (typeof raw !== "string" || raw === "") return null; // unbekannte Form: Hülle bleibt sichtbar
    return { inner: "delta", index, stream: dt === "thinking_delta" ? "thinking" : "assistant", text: raw };
  }
  if (ev.type === "content_block_stop") return { inner: "stop", index, stream: "assistant", text: "" };
  return null; // message_start / message_delta / message_stop: Usage, kein Text
}
