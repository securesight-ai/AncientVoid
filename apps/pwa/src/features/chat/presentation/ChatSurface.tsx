import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import {
  CHAT_STYLES,
  CHAT_STYLE_KEYS,
  START_SUGGESTION_KEYS,
  type ChatStyle,
} from "../domain/start.ts";
import { isBusy } from "../domain/status.ts";
import { provenanceOf } from "../domain/provenance.ts";
import { shownAt } from "./moment.ts";
import { tChat } from "../i18n.ts";
import { ChatAppearanceSheet } from "./ChatAppearanceSheet.tsx";
import { ChatHistoryDrawer } from "./ChatHistoryDrawer.tsx";
import { ChatThread } from "./ChatThread.tsx";
import { useChatConversation } from "./use-chat-conversation.ts";

/**
 * Chat-Fassade — die Fläche: große Eingabe, drei Vorschläge, Antwortlänge, Marken-Kopf und
 * der Weg zurück in die bisherige Oberfläche. Seit WP3 hängt daran die echte Unterhaltung:
 * Fragen werden gesendet, der Status wechselt mit, Antworten erscheinen.
 */
export function ChatSurface({ sessionId }: { sessionId: string | null }) {
  const ports = useChatFrame();
  const state = useChatConversation(ports.conversation, sessionId);
  const [draft, setDraft] = useState(() => ports.draft.read());
  const [style, setStyle] = useState<ChatStyle>(() => ports.style.get());
  /** Eine Schublade auf einmal: Verlauf oder Aussehen. */
  const [sheet, setSheet] = useState<"none" | "history" | "appearance">("none");

  useEffect(() => {
    ports.draft.write(draft);
  }, [draft]);

  const chooseStyle = (next: ChatStyle): void => {
    setStyle(next);
    ports.style.set(next);
  };

  const ask = (): void => {
    if (draft.trim() === "") return;
    void ports.conversation.send(draft, style);
    setDraft("");
  };

  const ready = ports.conversation.ready();
  const empty = state.entries.length === 0 && state.pending.length === 0;
  // „Warum diese Antwort?“: nur belegte Fakten, kein ausgedachtes Denkbild.
  const profile = state.profile?.enabled === true ? state.profile : null;
  const why = ready
    ? provenanceOf({
        adapter: profile?.adapter ?? null,
        model: state.session?.model ?? profile?.model ?? null,
        project: state.session?.project ?? profile?.project ?? null,
        sessionId: state.sessionId,
        sessionTitle: state.session?.title ?? null,
        answeredAt: shownAt(ready.answer.ts),
        style: style ? tChat(CHAT_STYLE_KEYS[style]) : null,
        sourceCount: ready.sources.length,
        neededApproval: state.neededApproval,
        questionCount: state.entries.filter(
          (entry) => entry.kind === "question",
        ).length,
      })
    : [];

  const openHistory = (): void => {
    void ports.conversation.loadHistory();
    setSheet(sheet === "history" ? "none" : "history");
  };

  return (
    <ChatFrame
      tools={
        <>
          <button
            class={`chat-tool${sheet === "history" ? " is-on" : ""}`}
            type="button"
            onClick={() => openHistory()}
          >
            {tChat("chat.history")}
          </button>
          <button
            class={`chat-tool${sheet === "appearance" ? " is-on" : ""}`}
            type="button"
            onClick={() =>
              setSheet(sheet === "appearance" ? "none" : "appearance")
            }
          >
            {tChat("chat.customize")}
          </button>
        </>
      }
      footer={
        <ChatComposer
          draft={draft}
          style={style}
          onDraft={setDraft}
          onStyle={chooseStyle}
          onAsk={ask}
        />
      }
    >
      {sheet === "history" && (
        <ChatHistoryDrawer
          rows={state.history}
          openSessionId={sessionId}
          onOpen={(id) => {
            setSheet("none");
            ports.showSession(id);
          }}
          onClose={() => setSheet("none")}
        />
      )}
      {sheet === "appearance" && (
        <ChatAppearanceSheet appearance={ports.appearance} />
      )}

      {empty ? (
        <>
          <h1 class="chat-headline">{tChat("chat.headline")}</h1>
          <p class="chat-subline">{tChat("chat.subline")}</p>
          <div class="chat-suggestions">
            {START_SUGGESTION_KEYS.map((key) => (
              <button
                class="chat-suggestion"
                type="button"
                onClick={() => setDraft(tChat(key))}
              >
                {tChat(key)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div class="chat-thread-head">
            <span class="chat-thread-title">{tChat("chat.thread")}</span>
            <button
              class="chat-new"
              type="button"
              onClick={() => ports.newChat()}
            >
              {tChat("chat.new_chat")}
            </button>
          </div>
          <ChatThread
            entries={state.entries}
            pending={state.pending}
            status={state.status}
            busy={isBusy(state.status)}
            loading={state.loading}
            sources={ready?.sources ?? []}
            followUps={ready?.followUps ?? []}
            canInterrupt={
              state.profile?.enabled === true &&
              state.profile.capabilities.interrupt
            }
            why={why}
            onFollowUp={(prompt) => {
              setDraft("");
              void ports.conversation.send(prompt, style);
            }}
            onStop={() => void ports.conversation.stop()}
          />
        </>
      )}

      {state.error !== null && (
        <p class="chat-error">{tChat(state.error.key as "chat.off")}</p>
      )}
    </ChatFrame>
  );
}

/** Die Eingabe als Fuß der Fläche: sie bleibt stehen, während der Verlauf darüber scrollt. */
function ChatComposer({
  draft,
  style,
  onDraft,
  onStyle,
  onAsk,
}: {
  draft: string;
  style: ChatStyle;
  onDraft(text: string): void;
  onStyle(next: ChatStyle): void;
  onAsk(): void;
}) {
  return (
    <div class="chat-composer">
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
function ChatFrame({
  children,
  footer,
  tools,
}: {
  children?: ComponentChildren;
  footer?: ComponentChildren;
  tools?: ComponentChildren;
}) {
  const ports = useChatFrame();
  return (
    <div class="chat-shell">
      <header class="chat-top">
        <span class="chat-brand">
          <span class="chat-brand-logo" aria-hidden="true" />
          <span class="chat-brand-name">{tChat("chat.brand")}</span>
          <span class="chat-brand-note">{tChat("chat.brand_note")}</span>
        </span>
        <span class="chat-tools">
          {tools}
          <button
            class="chat-surface-link"
            type="button"
            onClick={() => ports.openClassic()}
          >
            <span class="chat-link-full">{tChat("chat.surface_classic")}</span>
            <span class="chat-link-short">
              {tChat("chat.surface_classic_short")}
            </span>
          </button>
        </span>
      </header>
      <div class="chat-scroll">
        <div class="chat-main">{children}</div>
      </div>
      {footer !== undefined && <div class="chat-footer">{footer}</div>}
    </div>
  );
}

/**
 * Dieselbe Fläche ohne Inhalt: während das Chat-Profil lädt, und für einen Hub, der keinen
 * Chat anbietet. Der Weg zurück ist sichtbar — niemand sitzt auf einer Sackgasse.
 */
export function ChatNotice({ message }: { message: string }) {
  return (
    <ChatFrame>
      <p class="chat-notice">{message}</p>
    </ChatFrame>
  );
}
