import {
  CHAT_STYLES,
  CHAT_STYLE_KEYS,
  type ChatStyle,
} from "../domain/start.ts";
import { attachmentLabel } from "../domain/attachments.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import { tChat } from "../i18n.ts";

/** Die Eingabe als Fuß der Fläche: sie bleibt stehen, während der Verlauf darüber scrollt. */
export function ChatComposer({
  draft,
  style,
  onDraft,
  onStyle,
  onAsk,
  attached,
  attachNote,
  uploading,
  canAttach,
  onPick,
  onRemove,
}: {
  draft: string;
  style: ChatStyle;
  onDraft(text: string): void;
  onStyle(next: ChatStyle): void;
  onAsk(): void;
  attached: ChatAttachmentRef[];
  attachNote: string;
  uploading: boolean;
  canAttach: boolean;
  onPick(files: File[]): void;
  onRemove(id: string): void;
}) {
  return (
    <div class="chat-composer">
      {attached.length > 0 && (
        <div class="chat-attachments">
          {attached.map((one) => (
            <span class="chat-attachment" key={one.id}>
              {attachmentLabel(one)}
              <button
                class="chat-attachment-remove"
                type="button"
                aria-label={tChat("chat.attach_remove")}
                onClick={() => onRemove(one.id)}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      {attachNote !== "" && <p class="chat-attach-note">{attachNote}</p>}
      <textarea
        class="chat-input"
        rows={3}
        value={draft}
        placeholder={tChat("chat.input_placeholder")}
        onInput={(e) => onDraft((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => {
          const event = e as KeyboardEvent;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onAsk();
          }
        }}
      />
      <div class="chat-composer-row">
        {canAttach && (
          <label class="chat-attach" title={tChat("chat.attach_hint")}>
            <input
              class="chat-attach-input"
              type="file"
              multiple
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                onPick([...(input.files ?? [])]);
                input.value = "";
              }}
            />
            <span>
              {uploading
                ? tChat("chat.attach_uploading")
                : tChat("chat.attach")}
            </span>
          </label>
        )}
        <div
          class="chat-styles"
          role="group"
          aria-label={tChat("chat.style_label")}
        >
          <span class="chat-styles-label">{tChat("chat.style_label")}</span>
          {CHAT_STYLES.map((option) => (
            <button
              class={`chat-style${option === style ? " is-on" : ""}`}
              type="button"
              aria-pressed={option === style}
              onClick={() => onStyle(option)}
            >
              {tChat(CHAT_STYLE_KEYS[option])}
            </button>
          ))}
        </div>
        <button
          class="chat-send"
          type="button"
          disabled={draft.trim() === ""}
          onClick={() => onAsk()}
        >
          {tChat("chat.send")}
        </button>
      </div>
    </div>
  );
}

/** Kopf und Fläche — die gemeinsame Hülle von Chat und Hinweis. */
