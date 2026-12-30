import { assistantMessages } from "@ancientvoid/contracts";
import { stripStyleMarker } from "./prompt-marker.ts";
import { splitFollowUpLine } from "@ancientvoid/contracts";
import { filesOf, markSaved, type ChatFile } from "./files.ts";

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
  /** K5: Von einer sehr langen Frage steht hier nur der Anfang, bis der Volltext geholt ist. */
  blobRef?: string | null;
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
  /** Dateien, die der Hub am Ende dieses Zugs gefunden hat. */
  files: ChatFile[];
  /** Eine kurze Ansage mitten in der Arbeit, keine Antwort: Es folgt noch ein Werkzeug, oder der Zug läuft noch. */
  interim: boolean;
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

/** Länger ist keine Ankündigung mehr, sondern ein Ergebnis — das bleibt stehen. */
const ANNOUNCEMENT_MAX = 280;

/**
 * „Ich schaue mir kurz den Projektstand an“: eine kurze Meldung vor einem Werkzeug, der im selben Zug noch eine
 * mindestens so lange Antwort folgt. Sie ist Arbeitsgeräusch und verrät, was im Hintergrund läuft; Modelle schreiben
 * sie trotz Weisung. Im Zweifel bleibt der Text stehen, und die klassische Oberfläche zeigt weiter alles.
 */
function announcements(events: readonly ChatEvent[]): Set<number> {
  const hidden = new Set<number>();
  let turn: { seq: number; length: number; tool: boolean }[] = [];
  const close = (): void => {
    const last = turn.at(-1);
    for (const one of turn) if (last && one !== last && one.tool && one.length < ANNOUNCEMENT_MAX && one.length <= last.length) hidden.add(one.seq);
    turn = [];
  };
  for (const event of events) {
    if (event.type === "user") close();
    else if (event.type === "assistant") turn.push({ seq: event.seq, length: (str(event.payload.text) ?? event.summary).trim().length, tool: false });
    else if (event.type === "tool_use" && turn.length > 0) turn.at(-1)!.tool = true;
  }
  close();
  return hidden;
}

const TURN_ENDS: ReadonlySet<unknown> = new Set(["session.turn_end", "session.main_turn_end", "session.interrupted", "session.stopped"]);

/** Kurze Texte, nach denen im selben Zug noch gearbeitet wird. Sie bleiben lesbar, bekommen aber keine Knöpfe. */
function interims(events: readonly ChatEvent[]): Set<number> {
  const found = new Set<number>();
  let open: number | null = null;
  for (const event of events) {
    if (event.type === "assistant") {
      if (open !== null) found.add(open);
      open = (str(event.payload.text) ?? event.summary).trim().length < ANNOUNCEMENT_MAX ? event.seq : null;
    } else if (event.type === "tool_use" && open !== null) {
      found.add(open);
      open = null;
    } else if (event.type === "user" || (event.type === "system" && TURN_ENDS.has(event.payload.kind))) open = null;
  }
  if (open !== null) found.add(open);
  return found;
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
  const messages = assistantMessages(ordered);
  const hidden = announcements(messages);
  const interim = interims(messages);
  const answers: ChatAnswer[] = [];
  for (const event of messages) {
    if (event.type === "user") {
      const whole = str(event.payload.text);
      const text = stripStyleMarker(whole ?? event.summary);
      if (text === "") continue;
      entries.push({
        kind: "question",
        seq: event.seq,
        ts: event.ts,
        text,
        ...(whole === null && event.blobRef !== null ? { blobRef: event.blobRef } : {}),
        attachments: chipsOf(event.payload),
      });
      continue;
    }
    if (event.type === "system" && event.payload.kind === "session.artifacts") {
      const last = answers.at(-1);
      if (last) last.files = [...last.files, ...filesOf(event.payload)];
    } else if (event.type === "system" && event.payload.kind === "session.artifact_saved") markSaved(answers, event.payload);
    if (event.type !== "assistant" || hidden.has(event.seq)) continue;
    const whole = str(event.payload.text);
    // K5: ausgelagerte Antwort — der Strom trägt nur eine Vorschau im `summary`.
    // Auch die Antwort kann den Stil-Marker am Ende tragen (Adapter, die den Prompt spiegeln).
    const written = splitFollowUpLine(stripStyleMarker(whole ?? event.summary));
    if (written.text === "" && written.suggestions.length === 0) continue;
    const answer: ChatAnswer = {
      kind: "answer",
      seq: event.seq,
      endSeq: event.endSeq ?? event.seq,
      ts: event.ts,
      text: written.text,
      suggestions: written.suggestions,
      blobRef: whole === null ? event.blobRef : null,
      files: [],
      interim: interim.has(event.seq),
    };
    answers.push(answer);
    entries.push(answer);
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
