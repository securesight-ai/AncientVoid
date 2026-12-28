import { useState } from "preact/hooks";
import {
  CHAT_STYLES,
  CHAT_STYLE_KEYS,
  type ChatStyle,
} from "../domain/start.ts";
import { attachmentLabel } from "../domain/attachments.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import type { ChatSpeechPhase } from "../application/use-chat-speech.ts";
import type { ChatSpeechIssue } from "../domain/voice.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";

function speechLabel(phase: ChatSpeechPhase): "chat.listen" | "chat.listen_stop" | "chat.listen_checking" | "chat.listen_transcribing" {
  if (phase === "listening") return "chat.listen_stop";
  if (phase === "checking") return "chat.listen_checking";
  if (phase === "transcribing") return "chat.listen_transcribing";
  return "chat.listen";
}

function speechIssueText(issue: ChatSpeechIssue): "chat.listen_unsupported" | "chat.listen_denied" | "chat.listen_unavailable" | "chat.listen_failed" {
  if (issue === "denied") return "chat.listen_denied";
  if (issue === "unavailable") return "chat.listen_unavailable";
  if (issue === "unsupported") return "chat.listen_unsupported";
  return "chat.listen_failed";
}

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
  canPhoto,
  canAudio,
  onPick,
  onRemove,
  speechPhase,
  speechIssue,
  onListen,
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
  canPhoto: boolean;
  canAudio: boolean;
  onPick(files: File[]): void;
  onRemove(id: string): void;
  speechPhase: ChatSpeechPhase;
  speechIssue: ChatSpeechIssue | null;
  onListen(): void;
}) {
  const [dragging, setDragging] = useState(false);
  const takeFiles = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    onPick([...(input.files ?? [])]);
    input.value = "";
  };
  return (
    <div
      class={`chat-composer${dragging ? " is-dragging" : ""}`}
      onDragOver={(e) => {
        if (!canAttach) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!canAttach) return;
        const files = [...(e.dataTransfer?.files ?? [])];
        if (files.length > 0) onPick(files);
      }}
    >
      {dragging && canAttach && (
        <p class="chat-drop-hint">{tChat("chat.drop_hint")}</p>
      )}
      {attached.length > 0 && (
        <div class="chat-attachments">
          {attached.map((one) => (
            <span class="chat-attachment" key={one.id}>
              <ChatIcon name="attach" />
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
      {speechPhase === "error" && speechIssue !== null && (
        <p class="chat-attach-note">{tChat(speechIssueText(speechIssue))}</p>
      )}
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
          <div class="chat-attach-group">
            <label class="chat-attach" title={tChat("chat.attach_hint")}>
              <input
                class="chat-attach-input"
                type="file"
                multiple
                disabled={uploading}
                onChange={takeFiles}
              />
              <ChatIcon name="attach" />
              <span>
                {uploading
                  ? tChat("chat.attach_uploading")
                  : tChat("chat.attach")}
              </span>
            </label>
            {canPhoto && (
              <label class="chat-attach" title={tChat("chat.attach_photo_hint")}>
                <input
                  class="chat-attach-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploading}
                  onChange={takeFiles}
                />
                <ChatIcon name="camera" />
                <span>{tChat("chat.attach_photo")}</span>
              </label>
            )}
            {canAudio && (
              <label class="chat-attach" title={tChat("chat.attach_audio_hint")}>
                <input
                  class="chat-attach-input"
                  type="file"
                  accept="audio/*"
                  disabled={uploading}
                  onChange={takeFiles}
                />
                <ChatIcon name="audio" />
                <span>{tChat("chat.attach_audio")}</span>
              </label>
            )}
          </div>
        )}
        <button
          class={`chat-mic${speechPhase === "listening" ? " is-on" : ""}`}
          type="button"
          aria-pressed={speechPhase === "listening"}
          disabled={speechPhase === "checking" || speechPhase === "transcribing"}
          title={tChat(speechLabel(speechPhase))}
          onClick={() => onListen()}
        >
          <ChatIcon name="mic" />
          <span>{tChat(speechLabel(speechPhase))}</span>
        </button>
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
          <ChatIcon name="send" />
          <span>{tChat("chat.send")}</span>
        </button>
      </div>
    </div>
  );
}

/** Kopf und Fläche — die gemeinsame Hülle von Chat und Hinweis. */
