import { assistantMessages } from "@ancientvoid/contracts";
import { stripStyleMarker } from "./prompt-marker.ts";
import { splitFollowUpLine } from "./followup-line.ts";

/**
 * Chat-Fassade WP3 — was in der Chat-Fläche als Text steht.
 *
 * Der Hub führt einen Ereignisstrom (`user`, `assistant`, `thinking`, `tool_use`,
 * `tool_result`, `gate`, `error`, `system`). Die Fassade zeigt daraus **nur** Frage und
 * Antwort. Denken, Werkzeuge und Systemzeilen werden nie als Text dargestellt — sie speisen
 * die Statuszeile (`status.ts`) und das Ende eines Zugs. Das ist Absicht und im Plan
 * festgehalten: der Chat erklärt keine Technik.
 */

/** Die Ereignisform, wie sie Hub-Leitung und Events-Route liefern (bewusst offener Typ). */
export interface ChatEvent {
  seq: number;
  ts: string;
  sessionId: string;
  type: string;
  summary: string;
  payload: Record<string, unknown>;
  blobRef: string | null;
  /** BUG-0471: `seq` des letzten Abschnitts einer gefügten Antwort. */
  endSeq?: number;
}

/** Ein Anhang an einer Frage — als Chip, nicht als Text. */
interface ChatAttachmentChip {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
}

export interface ChatQuestion {
  kind: "question";
  seq: number;
  ts: string;
  text: string;
  attachments: ChatAttachmentChip[];
}

export interface ChatAnswer {
  kind: "answer";
  seq: number;
  endSeq: number;
  ts: string;
  text: string;
  /**
   * K5: eine zu große Antwort liegt nur als Blob im Hub. Dann steht hier die Vorschau und
   * `blobRef` zeigt, wo der ganze Text liegt; `vollständig` ist false, bis er geladen ist.
   */
  blobRef: string | null;
  /**
   * Die Folgefragen, die das Modell am Ende der Antwort selbst vorgeschlagen hat (Zeile
   * „Folgefragen: …"). Leere Liste, wenn keine gesetzt oder keine brauchbar war.
   */
  suggestions: string[];
}

export type ChatEntry = ChatQuestion | ChatAnswer;

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

function chipsOf(payload: Record<string, unknown>): ChatAttachmentChip[] {
  const raw = payload.attachments;
  if (!Array.isArray(raw)) return [];
  const chips: ChatAttachmentChip[] = [];
  for (const item of raw) {
    const rec = item as Record<string, unknown>;
    const id = str(rec.id);
    const name = str(rec.name);
    if (!id || !name) continue;
    chips.push({
      id,
      name,
      mimeType: str(rec.mimeType) ?? "application/octet-stream",
      bytes: typeof rec.bytes === "number" && rec.bytes >= 0 ? rec.bytes : 0,
    });
  }
  return chips;
}

/**
 * Der Strom als Gespräch. Fragen und Antworten in ihrer Reihenfolge; alles andere fehlt.
 *
 * Mehrere `assistant`-Abschnitte einer Antwort sind **ein** Eintrag — dafür sorgt die
 * bestehende Vertragsregel `assistantMessages` (BUG-0471), dieselbe wie in der klassischen
 * Oberfläche. Der interne Stil-Marker wird entfernt, damit er nie zu lesen ist.
 */
export function transcriptOf(events: readonly ChatEvent[]): ChatEntry[] {
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const entries: ChatEntry[] = [];
  for (const event of assistantMessages(ordered)) {
    if (event.type === "user") {
      const text = stripStyleMarker(str(event.payload.text) ?? event.summary);
      if (text === "") continue;
      entries.push({
        kind: "question",
        seq: event.seq,
        ts: event.ts,
        text,
        attachments: chipsOf(event.payload),
      });
      continue;
    }
    if (event.type !== "assistant") continue;
    const whole = str(event.payload.text);
    // K5: ausgelagerte Antwort — der Strom trägt nur eine Vorschau im `summary`.
    // Auch die Antwort kann den Stil-Marker am Ende tragen (Adapter, die den Prompt spiegeln).
    const written = splitFollowUpLine(stripStyleMarker(whole ?? event.summary));
    if (written.text === "" && written.suggestions.length === 0) continue;
    entries.push({
      kind: "answer",
      seq: event.seq,
      endSeq: event.endSeq ?? event.seq,
      ts: event.ts,
      text: written.text,
      suggestions: written.suggestions,
      blobRef: whole === null ? event.blobRef : null,
    });
  }
  return entries;
}

/** Der jüngste Zug: die Antwort auf die letzte Frage, falls sie schon da ist. */
export function lastAnswerOf(entries: readonly ChatEntry[]): ChatAnswer | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (entry?.kind === "answer") return entry;
  }
  return null;
}
