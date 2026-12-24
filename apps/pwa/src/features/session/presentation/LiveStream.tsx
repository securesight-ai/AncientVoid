import { useState } from "preact/hooks";
import type { ChatLevel } from "../domain/chat-level.ts";
import type { LiveText } from "../domain/live-frames.ts";
import { tSession } from "../i18n.ts";

/** Der wachsende Live-Strom (Denken und Antwort) eines laufenden Zugrahmens.
 *
 * ADR-0083: die Teiltexte kommen als transiente Rahmen über den Schwanz-WebSocket an;
 * die dauerhaften Block-Ereignisse holen alles ein. Dieser Baustein ist der **einzige**
 * Ort, der diesen Strom darstellt — in jeder Stufe des Chats (Nutzerfund 24.11.2026: der
 * Strom hing an einem einzigen Reiter). Die Antwort wächst überall sichtbar mit; das Denken
 * steht nur in „Alles“ offen, in „Details“ als zugeklappte Notiz, im Überblick als bloße
 * Zeile „Denkt …“ — und auch die nur, wenn keine laufende Arbeit sie schon trägt.
 */
export function LiveStream({ live, level, working }: { live: LiveText | null | undefined; level: ChatLevel; working: boolean }) {
  if (!live || (!live.assistant && !live.thinking)) return null;
  const activity = level === "overview" && live.thinking && !live.assistant && !working;
  if (level === "overview" && !activity && !live.assistant) return null;
  return (
    <div data-testid="chat-live" aria-live="polite">
      {activity ? (
        <div class="turn-work running" data-testid="chat-live-activity">
          <div class="turn-summary turn-activity">
            <span class="turn-mark mv-breathe" aria-hidden="true" />
            <span class="turn-summary-text">{tSession("session.activity_thinking")}</span>
          </div>
        </div>
      ) : null}
      {level === "details" && live.thinking ? <LiveThought text={live.thinking} /> : null}
      {level === "all" && live.thinking ? (
        /* Das live uebertragene Denken ist eine Denk-Notiz wie jede andere: dieselbe Klasse,
         * also auch dieselbe Groesse und derselbe Grund (Nutzerfund 17.11.2026). */
        <div class="turn-note thinking chat-live-note" data-testid="chat-live-thinking">
          {live.thinking}
          <span class="chat-live-caret" aria-hidden="true" />
        </div>
      ) : null}
      {live.assistant ? (
        <div class="chat-live">
          <span class="chat-live-label">{tSession("session.answering")}</span>
          <div class="chat-live-part" data-testid="chat-live-assistant">
            {live.assistant}
            <span class="chat-live-caret" aria-hidden="true" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LiveThought({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="turn-note thinking chat-live-note" data-testid="chat-live-thinking">
      <button type="button" class="turn-note-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span> {tSession("session.activity_thinking")}
      </button>
      {open && <div class="chat-live-thought">{text}<span class="chat-live-caret" aria-hidden="true" /></div>}
    </div>
  );
}
