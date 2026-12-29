import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import { CHAT_STYLE_KEYS, type ChatStyle } from "../domain/start.ts";
import { isBusy } from "../domain/status.ts";
import { NO_PROVENANCE, provenanceOf } from "../domain/provenance.ts";
import { dedupeAttachments } from "../domain/attachments.ts";
import { speakableText, withTranscript } from "../domain/voice.ts";
import { uploadAttachments } from "../application/attachments.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import { shownAt } from "./moment.ts";
import { tChat } from "../i18n.ts";
import { ChatAppearanceSheet } from "./ChatAppearanceSheet.tsx";
import { ChatSurfaceTools } from "./ChatSurfaceTools.tsx";
import { ChatHistoryRail } from "./ChatHistoryRail.tsx";
import { ChatFrame } from "./ChatFrame.tsx";
export { ChatNotice } from "./ChatFrame.tsx";
import { ChatSourcesSheet } from "./ChatSourcesSheet.tsx";
import { ChatComposer } from "./ChatComposer.tsx";
import { ChatEmpty } from "./ChatEmpty.tsx";
import { ChatIcon } from "./ChatIcon.tsx";
import { chatFileLinks, ChatZoomImage } from "./ChatFiles.tsx";
import { ChatPlan } from "./ChatPlan.tsx";
import { ChatThread } from "./ChatThread.tsx";
import { useChatConversation } from "./use-chat-conversation.ts";
import { useChatRuntime } from "../application/use-chat-runtime.ts";
import { ChatRuntimeSheet } from "./ChatRuntimeSheet.tsx";
import { useChatSpeech } from "../application/use-chat-speech.ts";
import { useChatRead } from "../application/use-chat-read.ts";
import { useChatCopy } from "../application/use-chat-copy.ts";
import { useChatFiles, useChatImage } from "../application/use-chat-files.ts";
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
  /** Der Eingabestand in dem Moment, in dem das Zuhören anfängt — das Diktat setzt darauf auf. */
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [style, setStyle] = useState<ChatStyle>(() => ports.style.get());
  /** Ein Dialog auf einmal: Aussehen, Laufzeit oder Quellen. Der Verlauf ist die Leiste daneben. */
  const [sheet, setSheet] = useState<"none" | "appearance" | "runtime" | "sources">("none");
  /** Die Verlaufsleiste: auf dem Desktop standardmäßig offen, auf dem Handy zu, weil sie dort
   *  die Fläche bedeckt. Beides ist mit dem Verlaufs-Knopf jederzeit umschaltbar. */
  const [railOpen, setRailOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  /** WP4: Anhänge dieser Frage — hochgeladen, noch nicht abgesendet. */
  const [attached, setAttached] = useState<ChatAttachmentRef[]>([]);
  const [attachNote, setAttachNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  /** Eine frisch gestellte Frage rollt die Fläche nach — auch nach späterem Mitlesen. */
  const justAsked = useRef(false);
  const gateCount = useRef(0);
  const speech = useChatSpeech(ports.speech, {
    onAppend: (text) => setDraft((prev) => withTranscript(prev, text)),
    onField: (text) => setDraft(text),
    base: () => draftRef.current,
  });
  const read = useChatRead(ports.read);
  const copy = useChatCopy(ports.clipboard);
  const saving = useChatFiles(ports.files, state.sessionId);
  const image = useChatImage();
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
    // Eine eigene Frage holt die Antwort hervor, egal wie weit jemand vorher gelesen hat.
    const asked = justAsked.current;
    justAsked.current = false;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom || arrived || asked) el.scrollTop = el.scrollHeight;
  }, [state.lastSeq, state.pending.length, state.status, state.live.text, gate.items.length, state.plan === null]);

  const chooseStyle = (next: ChatStyle): void => {
    setStyle(next);
    ports.style.set(next);
  };

  const ask = (): void => {
    if (draft.trim() === "") return;
    justAsked.current = true;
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
  const openSession = state.sessionId;
  const { plan } = state;
  /** Solange etwas offen ist, sitzt die To-do-Zeile an der Eingabe; fertig wandert sie ins Gespräch. */
  const planOpen = plan !== null && plan.done < plan.total;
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
        work: state.work,
        questionCount: state.entries.filter(
          (entry) => entry.kind === "question",
        ).length,
      })
    : NO_PROVENANCE;

  useEffect(() => {
    if (profile === null) return;
    void ports.conversation.loadHistory();
  }, [profile, ports.conversation]);

  const toggleHistory = (): void => {
    void ports.conversation.loadHistory();
    setRailOpen((open) => !open);
  };

  /** Der Inhalt des Seitenteils: genau ein Dialog, immer an derselben Stelle. */
  const panelBody =
    sheet === "appearance" ? <ChatAppearanceSheet appearance={ports.appearance} />
      : sheet === "runtime" ? (
        <ChatRuntimeSheet
          display={runtime.display}
          currentPermissionMode={state.session?.permissionMode ?? ports.settings.get().permissionMode}
          permissionModes={currentHarness?.permissionModes ?? []}
          loading={runtime.loading}
          onPermission={(mode) => void ports.conversation.configure({ permissionMode: mode })}
          onModel={(model) => void ports.conversation.configure({ model })}
          onHandover={(adapter, model) => void ports.conversation.handoverTo(adapter, model)}
        />
      ) : sheet === "sources" ? <ChatSourcesSheet sources={ready?.sources ?? []} onClose={() => setSheet("none")} /> : null;

  return (
    <ChatFrame
      scrollRef={scrollRef}
      tools={
        <ChatSurfaceTools
          sheet={sheet}
          railOpen={railOpen}
          runtimeLabel={runtime.display.label}
          onHistory={toggleHistory}
          onAppearance={() => setSheet(sheet === "appearance" ? "none" : "appearance")}
          onRuntime={() => setSheet(sheet === "runtime" ? "none" : "runtime")}
        />
      }
      dock={plan !== null && planOpen && <ChatPlan plan={plan} docked />}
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
      rail={railOpen && (
        <ChatHistoryRail
          rows={state.history}
          openSessionId={sessionId}
          onOpen={(id) => ports.showSession(id)}
          onCollapse={() => setRailOpen(false)}
        />
      )}
      panel={sheet === "none" ? null : (
        <div class="chat-panel">
          {sheet !== "sources" && (
            <div class="chat-panel-head">
              <span class="chat-panel-label">{tChat(sheet === "appearance" ? "chat.customize" : "chat.runtime")}</span>
              <button class="chat-sheet-close" type="button" aria-label={tChat("chat.settings_close")} onClick={() => setSheet("none")}>✕</button>
            </div>
          )}
          {panelBody}
        </div>
      )}
    >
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
            live={state.live}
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
            links={openSession === null ? null : (files) => chatFileLinks(openSession, ports.files, files, saving, image.show)}
            attachmentHref={(id) => `#/sessions/${openSession ?? ""}/anhang/${id}`}
            attachmentSrc={openSession === null ? undefined : (id) => ports.files.attachmentUrl(id)}
            saving={saving}
            onStop={() => void ports.conversation.stop()}
            copiedSeq={copy.copiedSeq}
            copyFailedSeq={copy.failedSeq}
            onCopy={(seq, text) => copy.copy(seq, text)}
            read={read}
            onSpeak={(seq, text) => read.toggle(seq, speakableText(text))}
          />
          {plan !== null && !planOpen && <ChatPlan plan={plan} />}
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
      {image.shown !== null &&
        ports.renderLightbox({ title: image.shown.name, onClose: image.close, download: { href: image.shown.url, name: image.shown.name }, children: <ChatZoomImage image={image.shown} /> })}
    </ChatFrame>
  );
}
