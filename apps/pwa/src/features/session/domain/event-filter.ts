import type { SessionEvent } from "./session-event.ts";

/**
 * T1.6 filter engine — three presets per EPIC-P1 §2/§5 (AC-P1-4), not the
 * four ad-hoc ones P0 shipped ("Alle"/"Lesen"/"Tool-Calls"/"Denken").
 * "lesen" und "details" sind die beiden Chat-Stufen (chat-level.ts), die anderen filtern den Verlauf.
 * "Überwachen" hides large
 * tool_result payloads (AC-P1-4's ">2KB" — measured from EventStore's own
 * K5 byte count when the event was blob-offloaded, else a JSON-size
 * estimate, since the wire event doesn't carry an explicit byte count
 * otherwise).
 */
export type FilterPreset = "ueberwachen" | "debuggen" | "lesen" | "details";

const LARGE_TOOL_RESULT_BYTES = 2048;

function payloadByteEstimate(e: SessionEvent): number {
  const bytes = (e.payload as { bytes?: unknown }).bytes;
  if (typeof bytes === "number") return bytes;
  try {
    return JSON.stringify(e.payload).length;
  } catch {
    return 0;
  }
}

function isLargeToolResult(e: SessionEvent): boolean {
  return e.type === "tool_result" && payloadByteEstimate(e) > LARGE_TOOL_RESULT_BYTES;
}

/** BUG-0046: a thinking block whose text the provider did not deliver. Older stored events lack the `redacted` flag. */
export function isEmptyThinking(event: SessionEvent): boolean {
  if (event.type !== "thinking") return false;
  if (event.blobRef && event.payload.truncated === true) return false;
  const text = (event.payload as { text?: unknown }).text;
  return typeof text !== "string" || text.trim() === "";
}

/**
 * BUG-0474: Eine Einleitung kündigt den nächsten Schritt an und gehört zur Arbeit — ein Absatz von
 * höchstens `EINLEITUNG_MAX_CHARS`. Alles andere zwischen zwei Schritten ist eine Nachricht und steht
 * offen, auch wenn noch Arbeit folgt (die Erinnerung eines Harness, eine Rückfrage, ein weiterer Schritt):
 * So verschwand die Abschlussmeldung einer omp-Session in der gefalteten Arbeit. Die Grenze ist an
 * einem echten omp-Strom gemessen (2000 Ereignisse, 77 Meldungen zwischen Schritten): Einleitungen
 * bis 98 Zeichen, Meldungen ab 104 — omp schreibt zwischen den Schritten Befunde und Stand, nicht nur
 * „Jetzt die Tests:“.
 */
const EINLEITUNG_MAX_CHARS = 100;

export function istEinleitung(e: SessionEvent): boolean {
  if (e.type === "thinking") return true;
  const text = String(e.payload.text ?? "");
  return text.length <= EINLEITUNG_MAX_CHARS && !/\n\s*\n/.test(text);
}

/** EPIC-P126 (ADR-0168): der Befehl eines Menschen und sein Ergebnis — Tool-Ereignisse mit eigener Art. */
export function isShellEvent(e: SessionEvent): boolean {
  return (e.type === "tool_use" && e.payload.kind === "shell.run") || (e.type === "tool_result" && e.payload.kind === "shell.result");
}

export function showInChat(event: SessionEvent): boolean {
  if (isEmptyThinking(event)) return false; // nothing to read — it stays in the Verlauf
  if (isShellEvent(event)) return true; // ein Befehl aus dem Chat steht offen, nie in der gefalteten Arbeit
  if (event.type === "assistant" || event.type === "user" || event.type === "thinking") return true;
  if (event.type !== "system") return false;
  const payload = event.payload as { kind?: unknown; reason?: unknown; ok?: unknown };
  return (
    payload.kind === "opencode.model" ||
    payload.kind === "opencode.step_start" ||
    payload.kind === "acp.model" ||
    payload.kind === "acp.compaction_start" ||
    payload.kind === "acp.compaction_end" ||
    payload.kind === "claude.compaction_start" ||
    payload.kind === "claude.compaction_end" ||
    payload.kind === "codex.compaction_start" ||
    payload.kind === "codex.compaction_end" ||
    payload.kind === "pi.compaction_start" ||
    payload.kind === "pi.compaction_end" ||
    payload.kind === "pi.auto_compaction_start" ||
    payload.kind === "pi.auto_compaction_end" ||
    payload.kind === "session.skill_chain" ||
    payload.kind === "session.tail_gap" ||
    payload.kind === "provider.error" ||
    payload.kind === "access.needed" ||
    payload.kind === "access.secret_seen" ||
    // EPIC-P124: die Karte eines Zugangsvorschlags, ihr Hinweis und ihr Ergebnis stehen offen (sonst läge die Karte nur im Verlauf).
    payload.kind === "access.proposal" ||
    payload.kind === "access.proposal.open" ||
    payload.kind === "access.proposal.result" ||
    payload.kind === "cursor.usage_limit" ||
    payload.kind === "acp.queued" ||
    (payload.kind === "session.steer" && payload.ok === false) ||
    (payload.kind === "opencode.step_finish" && payload.reason === "length")
  );
}

export const FILTERS: { id: FilterPreset; label: string; keep: (e: SessionEvent) => boolean }[] = [
  { id: "lesen", label: "Lesen", keep: (e) => e.type !== "thinking" && showInChat(e) },
  { id: "details", label: "Details", keep: showInChat },
  {
    id: "ueberwachen",
    label: "Überwachen",
    keep: (e) => !isLargeToolResult(e),
  },
  { id: "debuggen", label: "Debuggen", keep: () => true },
];

/** T1.8: correlates a tool_use with its tool_result by the id both
 * adapters emit under (`payload.id` on tool_use, `payload.toolUseId` on
 * tool_result — verified consistent across adapter-claude and
 * adapter-codex's normalize.ts). */
export function toolIdOf(e: SessionEvent): string | undefined {
  if (e.type === "tool_use") return (e.payload as { id?: unknown }).id as string | undefined;
  if (e.type === "tool_result") return (e.payload as { toolUseId?: unknown }).toolUseId as string | undefined;
  return undefined;
}
