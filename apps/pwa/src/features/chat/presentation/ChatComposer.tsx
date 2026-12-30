import { useEffect, useRef, useState } from "preact/hooks";
import {
  CHAT_STYLES,
  CHAT_STYLE_KEYS,
  type ChatStyle,
} from "../domain/start.ts";
import { attachmentLabel } from "../domain/attachments.ts";
import { pasteFiles } from "../domain/paste-files.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import type { ChatSpeechPhase } from "../application/use-chat-speech.ts";
import type { ChatEngineNote as ChatEngineNoteView } from "../application/use-chat-engine.ts";
import type { ChatSpeechIssue } from "../domain/voice.ts";
import { tChat } from "../i18n.ts";
import type { ChatPlaceView } from "../application/use-chat-place.ts";
import type { ChatVerlauf } from "../application/use-chat-verlauf.ts";
import { ChatEngineNote } from "./ChatEngineNote.tsx";
import type { EffortChoice } from "../domain/denkaufwand.ts";
import { ChatEffort } from "./ChatEffort.tsx";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatPlaceLine } from "./ChatPlace.tsx";
import { ChatInput } from "./ChatInput.tsx";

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
  verlauf,
  style,
  onDraft,
  onStyle,
  effort,
  onEffort,
  onAsk,
  previews,
  attached,
  attachNote,
  uploading,
  canAttach,
  canPhoto,
  canAudio,
  canVideo,
  onPick,
  onRemove,
  onShowImage,
  speechPhase,
  speechIssue,
  speechNote,
  engineNote,
  onEngineDismiss,
  onListen,
  place,
}: {
  draft: string;
  style: ChatStyle;
  onDraft(text: string): void;
  onStyle(next: ChatStyle): void;
  effort: EffortChoice;
  onEffort(effort: string | null): void;
  onAsk(): void;
  /** Kleine Vorschaubilder der gleich gesendeten Anhänge, je Anhang-Id (Bild-Einfügen). */
  previews?: Record<string, string>;
  attached: ChatAttachmentRef[];
  attachNote: string;
  uploading: boolean;
  canAttach: boolean;
  canPhoto: boolean;
  canAudio: boolean;
  canVideo: boolean;
  onPick(files: File[]): void;
  onRemove(id: string): void;
  /** Eine eingefügte Vorschau in der Großansicht zeigen — Pflicht, damit der Weg nicht verloren gehen kann. */
  onShowImage(image: { url: string; name: string }): void;
  speechPhase: ChatSpeechPhase;
  speechIssue: ChatSpeechIssue | null;
  /** Satz für Text, der erst nach dem Absenden ankam — die Aufnahme endete, der Satz blieb. */
  speechNote: string;
  /** ADR-0195: Angebot, die eigene Erkennung einzurichten — mit Grund, Knopf, Fortschritt. */
  engineNote: ChatEngineNoteView | null;
  onEngineDismiss(): void;
  onListen(): void;
  place: ChatPlaceView;
  verlauf: ChatVerlauf;
}) {
  const [dragging, setDragging] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const attachRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);
  const takeFiles = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    onPick([...(input.files ?? [])]);
    input.value = "";
  };
  const choose = (input: HTMLInputElement | null): void => {
    setAttachOpen(false);
    input?.click();
  };
  useEffect(() => {
    if (!attachOpen) return;
    const outside = (event: Event): void => {
      if (!attachRef.current?.contains(event.target as Node)) setAttachOpen(false);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setAttachOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [attachOpen]);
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
      onPaste={(e) => {
        if (!canAttach) return;
        // Nur Dateien werden herausgenommen; reiner Text bleibt dem Eingabefeld.
        const files = pasteFiles(e.clipboardData);
        if (files.length === 0) return;
        e.preventDefault();
        onPick(files);
      }}
    >
      {dragging && canAttach && (
        <p class="chat-drop-hint">{tChat("chat.drop_hint")}</p>
      )}
      {attached.length > 0 && (
        <div class="chat-attachments">
          {attached.map((one) => (
            <span class="chat-attachment" key={one.id}>
              {previews?.[one.id] ? (
                <button
                  class="chat-attachment-thumb-open"
                  type="button"
                  aria-label={tChat("chat.image_open", { name: one.name })}
                  data-testid="chat-attach-open"
                  onClick={() => onShowImage({ url: previews[one.id] as string, name: one.name })}
                >
                  <img class="chat-attachment-thumb" src={previews[one.id]} alt="" />
                </button>
              ) : (
                <ChatIcon name="attach" />
              )}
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
      {speechNote !== "" && (
        <p class="chat-attach-note">{speechNote}</p>
      )}
      <ChatEngineNote note={engineNote} onDismiss={onEngineDismiss} />
      <ChatPlaceLine place={place} />
      <ChatInput draft={draft} onDraft={onDraft} onAsk={onAsk} place={place} verlauf={verlauf} />
      <div class="chat-composer-row">
        {canAttach && (
          <div class="chat-attach-wrap" ref={attachRef}>
            <button
              class={`chat-attach-toggle${attachOpen ? " is-open" : ""}${uploading ? " is-busy" : ""}`}
              type="button"
              aria-haspopup="menu"
              aria-expanded={attachOpen}
              aria-label={uploading ? tChat("chat.attach_uploading") : tChat("chat.attach_button")}
              title={tChat("chat.attach_hint")}
              disabled={uploading}
              onClick={() => setAttachOpen((open) => !open)}
            >
              <ChatIcon name="attach" />
              <span class="chat-btn-label">
                {uploading ? tChat("chat.attach_uploading") : tChat("chat.attach_button")}
              </span>
              <ChatIcon name="chevron" />
            </button>
            {attachOpen && (
              <div class="chat-attach-menu" role="menu" aria-label={tChat("chat.attach_choose")}>
                <p class="chat-attach-menu-title">{tChat("chat.attach_choose")}</p>
                <button class="chat-attach-option" type="button" role="menuitem" onClick={() => choose(fileRef.current)}>
                  <span class="chat-attach-option-icon"><ChatIcon name="attach" /></span>
                  <span class="chat-attach-option-text"><strong>{tChat("chat.attach")}</strong><small>{tChat("chat.attach_hint")}</small></span>
                </button>
                {canPhoto && (
                  <button class="chat-attach-option" type="button" role="menuitem" onClick={() => choose(photoRef.current)}>
                    <span class="chat-attach-option-icon"><ChatIcon name="camera" /></span>
                    <span class="chat-attach-option-text"><strong>{tChat("chat.attach_photo")}</strong><small>{tChat("chat.attach_photo_hint")}</small></span>
                  </button>
                )}
                {canVideo && (
                  <button class="chat-attach-option" type="button" role="menuitem" onClick={() => choose(videoRef.current)}>
                    <span class="chat-attach-option-icon"><ChatIcon name="video" /></span>
                    <span class="chat-attach-option-text"><strong>{tChat("chat.attach_video")}</strong><small>{tChat("chat.attach_video_hint")}</small></span>
                  </button>
                )}
                {canAudio && (
                  <button class="chat-attach-option" type="button" role="menuitem" onClick={() => choose(audioRef.current)}>
                    <span class="chat-attach-option-icon"><ChatIcon name="audio" /></span>
                    <span class="chat-attach-option-text"><strong>{tChat("chat.attach_audio")}</strong><small>{tChat("chat.attach_audio_hint")}</small></span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div class="chat-styles" role="group" aria-label={tChat("chat.style_label")}>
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
        <ChatEffort choice={effort} onEffort={onEffort} />
        <button
          class={`chat-mic${speechPhase === "listening" ? " is-on is-recording" : ""}`}
          type="button"
          aria-label={tChat(speechLabel(speechPhase))}
          aria-pressed={speechPhase === "listening"}
          disabled={speechPhase === "checking" || speechPhase === "transcribing"}
          title={tChat(speechLabel(speechPhase))}
          onClick={() => onListen()}
        >
          <ChatIcon name={speechPhase === "listening" ? "stop" : "mic"} />
          <span class="chat-btn-label">{tChat(speechLabel(speechPhase))}</span>
        </button>
        <button
          class="chat-send"
          type="button"
          aria-label={tChat("chat.send")}
          disabled={draft.trim() === "" && speechPhase !== "listening"}
          onClick={() => onAsk()}
        >
          <ChatIcon name="send" />
          <span class="chat-btn-label">{tChat("chat.send")}</span>
        </button>
      </div>
      {canAttach && (
        <>
          <input ref={fileRef} class="chat-attach-input" type="file" multiple disabled={uploading} aria-label={tChat("chat.attach_hint")} onChange={takeFiles} />
          {canPhoto && (
            <input ref={photoRef} class="chat-attach-input" type="file" accept="image/*" capture="environment" disabled={uploading} aria-label={tChat("chat.attach_photo_hint")} onChange={takeFiles} />
          )}
          {canVideo && (
            <input ref={videoRef} class="chat-attach-input" type="file" accept="video/*" disabled={uploading} aria-label={tChat("chat.attach_video_hint")} onChange={takeFiles} />
          )}
          {canAudio && (
            <input ref={audioRef} class="chat-attach-input" type="file" accept="audio/*" disabled={uploading} aria-label={tChat("chat.attach_audio_hint")} onChange={takeFiles} />
          )}
        </>
      )}
    </div>
  );
}

/** Kopf und Fläche — die gemeinsame Hülle von Chat und Hinweis. */
