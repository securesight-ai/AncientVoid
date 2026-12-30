import { useRef } from "preact/hooks";
import type { ChatVerlauf } from "../application/use-chat-verlauf.ts";
import type { ChatPlaceView } from "../application/use-chat-place.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatPlacePin } from "./ChatPlace.tsx";
import { useSchmal } from "./use-schmal.ts";

/**
 * Die Chat-Eingabe. Zwei Wege zurück in eigene Wörter:
 * Strg/Cmd+Z und Strg+Y in Bewegungen (kein Zeichen-für-Zeichen des Browsers) und
 * Pfeil hoch/runter durch die eigenen Fragen dieser Unterhaltung (ADR-0104).
 * Am schmalen Bildschirm zeigt ein Knopf die Liste — auf dem Handy gibt es keine Pfeiltasten.
 */
export function ChatInput(props: {
  draft: string;
  onDraft(text: string): void;
  onAsk(): void;
  place: ChatPlaceView;
  verlauf: ChatVerlauf;
}) {
  const { draft, onDraft, onAsk, place, verlauf } = props;
  const feldRef = useRef<HTMLTextAreaElement | null>(null);
  const schmal = useSchmal();
  // Rückgängig in Bewegungen statt Zeichen — die Regel liegt beim Composer-Feature, hier hängt sie am Feld.
  verlauf.eingabe.rückgängig({ value: draft, onChange: onDraft, feld: feldRef });

  const einsetzen = (text: string | null): boolean => {
    if (text === null) return false;
    onDraft(text);
    requestAnimationFrame(() => {
      const feld = feldRef.current;
      if (!feld) return;
      feld.focus();
      feld.setSelectionRange(feld.value.length, feld.value.length);
    });
    return true;
  };

  return (
    <>
      {verlauf.offen ? (
        <div class="chat-history-list" role="listbox" aria-label={tChat("chat.prompt_label")} data-testid="chat-history-list">
          {verlauf.einträge.length === 0 ? (
            <div class="dim" data-testid="chat-history-empty">{tChat("chat.prompt_empty")}</div>
          ) : (
            verlauf.einträge.map((eintrag, i) => (
              <button
                key={`${i}-${eintrag.slice(0, 24)}`}
                type="button"
                role="option"
                aria-selected={i === verlauf.index}
                class={`chat-history-item${i === verlauf.index ? " is-active" : ""}`}
                onClick={() => {
                  if (einsetzen(verlauf.nehmen(eintrag))) verlauf.öffnen(false);
                }}
              >
                {verlauf.eingabe.kurz(eintrag)}
              </button>
            ))
          )}
        </div>
      ) : null}
      <div class="chat-input-wrap">
        <textarea
          class="chat-input"
          rows={3}
          ref={feldRef}
          value={draft}
          placeholder={tChat("chat.input_placeholder")}
          onInput={(e) => onDraft((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => {
            const event = e as KeyboardEvent;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onAsk();
              return;
            }
            if (event.key === "ArrowUp" && einsetzen(verlauf.blättern("zurück", feldRef.current, draft))) event.preventDefault();
            else if (event.key === "ArrowDown" && einsetzen(verlauf.blättern("vor", feldRef.current, draft))) event.preventDefault();
          }}
        />
        {schmal ? (
          <button
            class={`chat-history-toggle${verlauf.offen ? " is-open" : ""}`}
            type="button"
            aria-haspopup="listbox"
            aria-expanded={verlauf.offen}
            aria-label={tChat("chat.prompt_button")}
            title={tChat("chat.prompt_button")}
            data-testid="chat-history-toggle"
            onClick={() => verlauf.öffnen(!verlauf.offen)}
          >
            <ChatIcon name="history" />
          </button>
        ) : null}
        <ChatPlacePin place={place} />
      </div>
    </>
  );
}
