import type { ChatEngineNote as ChatEngineNoteView } from "../application/use-chat-engine.ts";
import { tChat } from "../i18n.ts";

/**
 * ADR-0195: die eigene Spracherkennung anbieten — ein Grund, ein Knopf, ein Fortschritt.
 * Der Text kommt fertig aus der Anwendung; hier steht nur, wie er daneben aussieht.
 */
export function ChatEngineNote({ note, onDismiss }: { note: ChatEngineNoteView | null; onDismiss(): void }) {
  if (note === null) return null;
  return (
    <p class="chat-engine-note">
      <span class="chat-engine-note-text">{note.text}</span>
      {note.action !== null && (
        <button class="chat-engine-note-action" type="button" onClick={() => note.run()}>
          {note.action}
        </button>
      )}
      <button class="chat-engine-note-dismiss" type="button" onClick={onDismiss}>
        {tChat("chat.engine_dismiss")}
      </button>
    </p>
  );
}
