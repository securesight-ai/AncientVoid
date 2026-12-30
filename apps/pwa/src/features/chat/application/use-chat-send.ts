import type { ChatStyle } from "../domain/start.ts";
import type { ChatConversation } from "./conversation.ts";
import type { ChatAttachmentRef } from "./ports.ts";

interface SendDeps {
  conversation: ChatConversation;
  style: ChatStyle;
  attached: readonly ChatAttachmentRef[];
  /** Leert die Anhänge; `restore` legt sie zurück. */
  clear(): void;
  restore(refs: readonly ChatAttachmentRef[]): void;
  draftRef: { current: string };
  setDraft(next: string): void;
  /** Reicht die gesendete Frage in den Geräte-Ring dieser Unterhaltung (ADR-0104). */
  gemerkt?(text: string): void;
}

/**
 * Eine Frage absenden. Das Feld wird sofort leer; ging nichts hinaus (Hub weg, Geheimnis angehalten und „Nicht senden“), kommt der
 * Text samt Anhängen zurück — außer es steht inzwischen schon etwas Neues da.
 */
export function useChatSend({ conversation, style, attached, clear, restore, draftRef, setDraft, gemerkt }: SendDeps): (text: string, withAttachments?: boolean) => void {
  return (text, withAttachments = false) => {
    const refs = withAttachments ? [...attached] : [];
    setDraft("");
    if (withAttachments) clear();
    void conversation.send(text, style, refs.map((one) => one.id)).catch(() => false).then((sent) => {
      if (sent) {
        gemerkt?.(text);
        return;
      }
      if (draftRef.current.trim() === "") setDraft(text);
      if (refs.length > 0) restore(refs);
    });
  };
}
