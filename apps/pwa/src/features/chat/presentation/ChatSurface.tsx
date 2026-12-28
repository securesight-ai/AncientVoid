import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import { CHAT_STYLE_KEYS, type ChatStyle } from "../domain/start.ts";
import { isBusy } from "../domain/status.ts";
import { provenanceOf } from "../domain/provenance.ts";
import { dedupeAttachments } from "../domain/attachments.ts";
import { speakableText, withTranscript } from "../domain/voice.ts";
import { uploadAttachments } from "../application/attachments.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import { shownAt } from "./moment.ts";
import { tChat } from "../i18n.ts";
import { ChatAppearanceSheet } from "./ChatAppearanceSheet.tsx";
import { ChatSurfaceTools } from "./ChatSurfaceTools.tsx";
import { ChatHistoryDrawer } from "./ChatHistoryDrawer.tsx";
import { ChatSourcesSheet } from "./ChatSourcesSheet.tsx";
import { ChatComposer } from "./ChatComposer.tsx";
import { ChatEmpty } from "./ChatEmpty.tsx";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatThread } from "./ChatThread.tsx";
import { useChatConversation } from "./use-chat-conversation.ts";
import { useChatRuntime } from "../application/use-chat-runtime.ts";
import { ChatRuntimeSheet } from "./ChatRuntimeSheet.tsx";
import { useChatSpeech } from "../application/use-chat-speech.ts";
import { useChatRead } from "../application/use-chat-read.ts";
import { useChatCopy } from "../application/use-chat-copy.ts";
import { useChatApprovals } from "../application/use-chat-approvals.ts";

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
  /** Eine Schublade auf einmal: Verlauf, Aussehen oder Quellen. */
  const [sheet, setSheet] = useState<"none" | "history" | "appearance" | "runtime" | "sources">("none");
  /** WP4: Anhänge dieser Frage — hochgeladen, noch nicht abgesendet. */
  const [attached, setAttached] = useState<ChatAttachmentRef[]>([]);
  const [attachNote, setAttachNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gateCount = useRef(0);
  const speech = useChatSpeech(ports.speech, (text) =>
    setDraft((prev) => withTranscript(prev, text)),
  );
  const read = useChatRead(ports.read);
  const copy = useChatCopy(ports.clipboard);
  const gate = useChatApprovals(ports.conversation, sessionId, state.status === "approval", state.lastSeq);
  const profile = state.profile?.enabled === true ? state.profile : null;
  const adapterId = state.session?.adapter ?? profile?.adapter ?? null;
  const runtimeModel = state.effectiveModel ?? state.session?.model ?? profile?.model ?? null;
  const runtime = useChatRuntime(ports.harness, ports.runtime, adapterId, runtimeModel);
  const currentHarness = runtime.infos.find((info) => info.id === adapterId) ?? null;
  const ApprovalCard = ports.approvals.ApprovalCard;

  useEffect(() => {
    ports.draft.write(draft);
  }, [draft]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const arrived = gate.items.length > gateCount.current;
    gateCount.current = gate.items.length;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom || arrived) el.scrollTop = el.scrollHeight;
  }, [state.lastSeq, state.pending.length, state.status, gate.items.length]);

  const chooseStyle = (next: ChatStyle): void => {
    setStyle(next);
    ports.style.set(next);
  };

  const ask = (): void => {
    if (draft.trim() === "") return;
    const ids = attached.map((one) => one.id);
    void ports.conversation.send(draft, style, ids);
    setDraft("");
    setAttached([]);
    setAttachNote("");
  };

  const pickFiles = (files: File[]): void => {
    if (files.length === 0) return;
    setUploading(true);
    setAttachNote("");
    uploadAttachments(ports.attachments, files, (result) => {
      if (result.failure === "too_big") setAttachNote(tChat("chat.attach_too_big"));
      else if (result.failure === "empty_file") setAttachNote(tChat("chat.attach_empty"));
      else if (result.failure === "failed") setAttachNote(tChat("chat.attach_failed"));
      if (result.refs.length > 0)
        setAttached((prev) => dedupeAttachments([...prev, ...result.refs]));
      setUploading(false);
    });
  };

  const canAttach =
    state.profile?.enabled === true &&
    (state.profile.capabilities.files || state.profile.capabilities.images);
  const canPhoto = state.profile?.enabled === true && state.profile.capabilities.images;
  const canAudio = state.profile?.enabled === true && state.profile.capabilities.files;
  const canVideo = state.profile?.enabled === true && state.profile.capabilities.files;

  const ready = ports.conversation.ready();
  const empty = state.entries.length === 0 && state.pending.length === 0;
  // „Warum diese Antwort?“: nur belegte Fakten, kein ausgedachtes Denkbild.
  const why = ready
    ? provenanceOf({
        adapter: state.session?.adapter ?? profile?.adapter ?? null,
        model: state.effectiveModel ?? state.session?.model ?? profile?.model ?? null,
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
      scrollRef={scrollRef}
      tools={
        <ChatSurfaceTools
          sheet={sheet}
          runtimeLabel={runtime.display.label}
          onHistory={openHistory}
          onAppearance={() => setSheet(sheet === "appearance" ? "none" : "appearance")}
          onRuntime={() => setSheet(sheet === "runtime" ? "none" : "runtime")}
        />
      }
      footer={<ChatComposer
        draft={draft}
        style={style}
        onDraft={setDraft}
        onStyle={chooseStyle}
        onAsk={ask}
        attached={attached}
        attachNote={attachNote}
        uploading={uploading}
        canAttach={canAttach}
        canPhoto={canPhoto}
        canAudio={canAudio}
        canVideo={canVideo}
        onPick={(files) => void pickFiles(files)}
        onRemove={(id) =>
          setAttached((prev) => prev.filter((one) => one.id !== id))
        }
        speechPhase={speech.phase}
        speechIssue={speech.issue}
        onListen={() => speech.toggle()}
      />}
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
      {sheet === "appearance" && <ChatAppearanceSheet appearance={ports.appearance} />}
      {sheet === "runtime" && (
        <ChatRuntimeSheet
          display={runtime.display}
          currentPermissionMode={state.session?.permissionMode ?? ports.settings.get().permissionMode}
          permissionModes={currentHarness?.permissionModes ?? []}
          loading={runtime.loading}
          onPermission={(mode) => void ports.conversation.configure({ permissionMode: mode })}
          onModel={(model) => void ports.conversation.configure({ model })}
          onHandover={(adapter, model) => void ports.conversation.handoverTo(adapter, model)}
        />
      )}
      {sheet === "sources" && (
        <ChatSourcesSheet sources={ready?.sources ?? []} onClose={() => setSheet("none")} />
      )}

      {empty ? (
        <ChatEmpty onPick={setDraft} />
      ) : (
        <>
          <div class="chat-thread-head">
            <span class="chat-thread-title">{tChat("chat.thread")}</span>
            <button
              class="chat-new"
              type="button"
              onClick={() => ports.newChat()}
            >
              <ChatIcon name="plus" />
              <span>{tChat("chat.new_chat")}</span>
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
            onSources={() => setSheet("sources")}
            onStop={() => void ports.conversation.stop()}
            copiedSeq={copy.copiedSeq}
            copyFailedSeq={copy.failedSeq}
            onCopy={(seq, text) => copy.copy(seq, text)}
            read={read}
            onSpeak={(seq, text) => read.toggle(seq, speakableText(text))}
          />
          {gate.items.length > 0 && (
            <div class="chat-approvals">
              {gate.items.map((req) => (
                <ApprovalCard key={req.id} req={req} onDecided={() => gate.reload()} />
              ))}
            </div>
          )}
        </>
      )}

      {state.error !== null && (
        <p class="chat-error">{tChat(state.error.key as "chat.off")}</p>
      )}
    </ChatFrame>
  );
}

type ChatFrameProps = { children?: ComponentChildren; footer?: ComponentChildren; tools?: ComponentChildren; scrollRef?: RefObject<HTMLDivElement | null> };
function ChatFrame({ children, footer, tools, scrollRef }: ChatFrameProps) {
  const ports = useChatFrame();
  return (
    <div class="chat-shell">
      <header class="chat-top">
        <span class="chat-brand">
          <span class="brand-cube chat-brand-cube" aria-hidden="true" />
          <span class="chat-brand-name">{tChat("chat.brand")}</span>
          <span class="chat-brand-note">{tChat("chat.brand_note")}</span>
        </span>
        <span class="chat-tools">
          {tools}
          <button
            class="chat-surface-link"
            type="button"
            aria-label={tChat("chat.surface_classic")}
            title={tChat("chat.surface_classic")}
            onClick={() => ports.openClassic()}
          >
            <ChatIcon name="layers" />
            <span>{tChat("chat.surface_classic_short")}</span>
          </button>
        </span>
      </header>
      <div class="chat-scroll" ref={scrollRef}>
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
