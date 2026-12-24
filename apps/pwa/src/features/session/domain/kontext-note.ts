import type { SessionEvent } from "./session-event.ts";

/** Messwerte und Verdichtungs-Meldungen: die zeigen, wie voll der Kontext ist — nie ein Ergebnis. */
const KONTEXT_KINDEN = new Set<string>([
  "pi.usage",
  "pi.context",
  "pi.early_compaction",
  "pi.compaction_start",
  "pi.compaction_end",
  "pi.auto_compaction_start",
  "pi.auto_compaction_end",
  "acp.compaction_start",
  "acp.compaction_end",
  "claude.compaction_start",
  "claude.compaction_end",
  "codex.compaction_start",
  "codex.compaction_end",
]);

export function istKontextMeldung(e: SessionEvent): boolean {
  return e.type === "system" && KONTEXT_KINDEN.has(String(e.payload.kind));
}

const tausender = (v: unknown): string | null =>
  typeof v === "number" && v > 0 ? `${Math.round(v / 1000)} K` : null;

/** Eine Zeile aus der Meldungsfolge — nur wenn wirklich verdichtet wurde. Reine
 * Messwerte bleiben weg, die stehen schon in der Kontextleiste oben. */
export function kontextNotiz(meldungen: readonly SessionEvent[]): { text: string; seq: number } | null {
  let verdichtet = false;
  let fenster: string | null = null;
  let vorher: string | null = null;
  let nachher: string | null = null;
  let knick = false;
  let seq = 0;
  for (const e of meldungen) {
    const p = e.payload as { kind?: unknown; contextInputTokens?: unknown; contextWindowTokens?: unknown };
    seq = e.seq;
    if (String(p.kind ?? "").includes("compaction")) verdichtet = true;
    if (String(p.kind ?? "").endsWith("compaction_start")) knick = true;
    fenster ??= tausender(p.contextWindowTokens);
    const wert = tausender(p.contextInputTokens);
    if (!wert) continue;
    if (knick) nachher ??= wert;
    else vorher ??= wert;
  }
  if (!verdichtet) return null;
  const teile = ["Kontext verdichtet"];
  if (vorher && nachher) teile.push(`${vorher} → ${nachher}`);
  if (fenster) teile.push(`Fenster ${fenster}`);
  return { text: teile.join(" · "), seq };
}
