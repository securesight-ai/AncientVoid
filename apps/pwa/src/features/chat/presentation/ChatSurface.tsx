import type { ComponentChildren, RefObject } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import { CHAT_STYLE_KEYS, type ChatStyle } from "../domain/start.ts";
import { isBusy } from "../domain/status.ts";
import { NO_PROVENANCE, provenanceOf } from "../domain/provenance.ts";
import { dedupeAttachments } from "../domain/attachments.ts";
import { speakableText, withTranscript } from "../domain/voice.ts";
import { useChatAttachments } from "../application/use-chat-attachments.ts";
import { useChatEngine } from "../application/use-chat-engine.ts";
import { useChatCompactions } from "../application/use-chat-compactions.ts";
import type { ChatAttachmentRef } from "../application/ports.ts";
import { useQuellen } from "../application/use-quellen.ts";
import { useZusatzFolgefragen } from "../application/use-folgefragen.ts";
import { lueckeInAntwort } from "../domain/folgefragen-luecke.ts";
import { useBildfaehigkeit } from "../application/use-bildfaehigkeit.ts";
import { bildAnerlaubt, blindenHinweisZeigen } from "../domain/bildfaehigkeit.ts";
import { shownAt } from "./moment.ts";
import { tChat } from "../i18n.ts";
import { errorText } from "./error-text.ts";
import { ChatHead } from "./ChatHead.tsx";
import { ChatHistoryRail } from "./ChatHistoryRail.tsx";
import { ChatFrame } from "./ChatFrame.tsx";
export { ChatNotice } from "./ChatFrame.tsx";
import { ChatComposer } from "./ChatComposer.tsx";
import { ChatEmpty } from "./ChatEmpty.tsx";
import { ChatPanel } from "./ChatPanels.tsx";
import { chatFileLinks, ChatZoomImage } from "./ChatFiles.tsx";
import { ChatThread } from "./ChatThread.tsx";
import { useChatConversation } from "./use-chat-conversation.ts";
import { useChatRuntime } from "../application/use-chat-runtime.ts";
import { useChatVoice } from "../application/use-chat-voice.ts";
import { useChatRead } from "../application/use-chat-read.ts";
import { useChatCopy } from "../application/use-chat-copy.ts";
import { useChatPlace } from "../application/use-chat-place.ts";
import { useChatFinder } from "./use-chat-finder.ts";
import { useChatFiles, useChatImage } from "../application/use-chat-files.ts";
import { useChatApprovals } from "../application/use-chat-approvals.ts";
import { type EffortChoice, effortChoice } from "../domain/denkaufwand.ts";
import { useChatSend } from "../application/use-chat-send.ts";
import { useChatStick } from "../application/use-chat-stick.ts";
import { useSchmal } from "./use-schmal.ts";
import { useChatVerlauf } from "../application/use-chat-verlauf.ts";

/** Keine Stufen anzubieten: der Abschaltfall, den beide Auswahlfelder schon kennen. */
const OHNE_STUFEN: EffortChoice = { levels: [], current: null, standard: null };

/**
 * Chat-Fassade — die Fläche: große Eingabe, drei Vorschläge, Antwortlänge, Marken-Kopf und
 * der Weg zurück in die bisherige Oberfläche. Seit WP3 hängt daran die echte Unterhaltung:
 * Fragen werden gesendet, der Status wechselt mit, Antworten erscheinen.
 */
export function ChatSurface({ sessionId, seq = null }: { sessionId: string | null; seq?: number | null }) {
  const ports = useChatFrame();
  const state = useChatConversation(ports.conversation, sessionId);
  const [draft, setDraft] = useState(() => ports.draft.read());
  /** Der Eingabestand in dem Moment, in dem das Zuhören anfängt — das Diktat setzt darauf auf. */
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [style, setStyle] = useState<ChatStyle>(() => ports.style.get());
  /** Ein Dialog auf einmal: Aussehen, Laufzeit oder Quellen. Der Verlauf ist die Leiste daneben. */
  const [sheet, setSheet] = useState<"none" | "appearance" | "runtime" | "sources">("none");
  /** WP4: Anhänge dieser Frage — hochgeladen, noch nicht abgesendet, mit Vorschau. */
  const { attached, note, uploading, previews, pick, remove, clear, restore } = useChatAttachments(ports.attachments);
  // Die eigenen Eingaben dieser Unterhaltung: Pfeiltasten und, am schmalen Bildschirm, eine Liste.
  const verlauf = useChatVerlauf(sessionId, ports.eingabe);
  const submit = useChatSend({ conversation: ports.conversation, style, attached, clear, restore, draftRef, setDraft, gemerkt: verlauf.merken });
  // Die gemessenen Verdichtungsläufe des Hub — die Grundlage, wenn eine Zahl genannt wird.
  const { grundlagen } = useChatCompactions(ports.compactions);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { railOpen, setRailOpen, search, openChat, openHit } = useChatFinder(ports, state, { sessionId, seq }, scrollRef);
  /** Eine frisch gestellte Frage rollt die Fläche nach — auch nach späterem Mitlesen. */
  const justAsked = useRef(false);
  const gateCount = useRef(0);
  /** ADR-0195: die eigene Spracherkennung anbieten, wenn jemand spricht und sie fehlt. */
  const engine = useChatEngine(ports.engine, ports.speechCount);
  /** Mikrofon: Zuhören, Hinweis auf zu spät Gekommenes, Ende bei Chatwechsel. */
  const { speech, voiceNote, absenden } = useChatVoice(ports.speech, sessionId, draftRef, setDraft, () => engine.spoken());
  const read = useChatRead(ports.read);
  const place = useChatPlace(ports.place, draft);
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
  // Am schmalen Bildschirm steht die Denkstufe als Icon in der Kopfzeile (`use-schmal.ts`).
  const schmal = useSchmal();
  // Die eigenen Eingaben dieser Unterhaltung: Pfeiltasten und, am schmalen Bildschirm, eine Liste.
  const stufen = effortChoice(currentHarness?.models ?? [], runtimeModel, state.session ? (state.session.effort ?? null) : state.startEffort);
  const waehleStufe = (effort: string | null): void => { void ports.conversation.configure({ effort }); };

  useEffect(() => {
    ports.draft.write(draft);
  }, [draft]);

  const chooseStyle = (next: ChatStyle): void => { setStyle(next); ports.style.set(next); };

  const ask = (): void => {
    // Die Aufnahme endet immer mit; was sie noch liefert, gehört in dieselbe Frage.
    absenden((text) => {
      justAsked.current = true;
      submit(text, true);
    });
  };

  // Quellen einer Antwort (Plan Punkt 3): die Abfrage läuft erst, wenn die Schublade öffnet.
  // Bildfähigkeit je Modell (Engine-Meldung, PR #2047): ein blindes Modell bekommt kein Bild angeboten.
  const bildmeldung = useBildfaehigkeit(ports.faehigkeiten, runtimeModel);
  const blind = blindenHinweisZeigen(bildmeldung, runtimeModel);
  const kannBild = bildAnerlaubt(bildmeldung);
  const canAttach =
    state.profile?.enabled === true &&
    kannBild &&
    (state.profile.capabilities.files || state.profile.capabilities.images);
  const canPhoto = state.profile?.enabled === true && state.profile.capabilities.images && kannBild;
  const canAudio = state.profile?.enabled === true && state.profile.capabilities.files;
  const canVideo = state.profile?.enabled === true && state.profile.capabilities.files;

  const ready = ports.conversation.ready();
  const quellstand = useQuellen(sheet === "sources", state.sessionId ?? null, state.entries, ports.quellen);
  const zusatzFolgefragen = useZusatzFolgefragen(state.sessionId ?? null, !isBusy(state.status), lueckeInAntwort(ready?.answer ?? null), String(state.entries.length), ports.folgefragen);
  // Eine eigene Frage oder eine neue Freigabe holt das Ende hervor, egal wie weit jemand vorher gelesen hat.
  useChatStick(scrollRef, [state.lastSeq, state.pending.length, state.status, state.live.text, gate.items.length, zusatzFolgefragen.length], () => {
    const wanted = justAsked.current || gate.items.length > gateCount.current;
    justAsked.current = false;
    gateCount.current = gate.items.length;
    return wanted;
  });
  const openSession = state.sessionId;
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

  /** Der Inhalt des Seitenteils: genau ein Dialog — die Auswahl liegt bei ChatPanel. */
  const panelBody = (
    <ChatPanel
      kind={sheet}
      ports={ports}
      state={state}
      runtime={runtime}
      adapterId={adapterId}
      sources={ready?.sources ?? []}
      belege={quellstand}
      sessionId={state.sessionId}
      onClose={() => setSheet("none")}
    />
  );

  return (
    <ChatFrame
      scrollRef={scrollRef}
      head={
        <ChatHead
          state={state}
          railOpen={railOpen}
          runtimeLabel={runtime.display.label}
          canInterrupt={state.profile?.enabled === true && state.profile.capabilities.interrupt}
          saving={saving}
          onStop={() => void ports.conversation.stop()}
          onHistory={toggleHistory}
          onAppearance={() => setSheet(sheet === "appearance" ? "none" : "appearance")}
          onRuntime={() => setSheet(sheet === "runtime" ? "none" : "runtime")}
          effort={schmal ? stufen : OHNE_STUFEN}
          onEffort={waehleStufe}
        />
      }
      footer={<ChatComposer
        draft={draft}
        style={style}
        onDraft={setDraft}
        onStyle={chooseStyle}
        effort={schmal ? OHNE_STUFEN : stufen}
        onEffort={waehleStufe}
        onAsk={ask}
        verlauf={verlauf}
        attached={attached}
        previews={previews}
        attachNote={blind ? tChat("chat.attach_blind_model") : note === null ? "" : tChat(note)}
        uploading={uploading}
        canAttach={canAttach}
        canPhoto={canPhoto}
        canAudio={canAudio}
        canVideo={canVideo}
        onPick={(files) => pick(files)}
        onRemove={remove}
        onShowImage={image.show}
        speechPhase={speech.phase}
        speechIssue={speech.issue}
        speechNote={voiceNote}
        engineNote={engine.note}
        onEngineDismiss={engine.dismiss}
        onListen={() => speech.toggle()}
        place={place}
      />}
      rail={railOpen && (
        <ChatHistoryRail
          rows={state.history}
          archiv={state.archiv}
          openSessionId={sessionId}
          search={search}
          onOpen={(id) => openChat(id)}
          onOpenHit={openHit}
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
          <ChatThread
            entries={state.entries}
            reviewDue={state.reviewDue}
            pending={state.pending}
            live={state.live}
            status={state.status}
          zusammenfassung={state.compactingSince ? { seit: state.compactingSince, grundlagen, adapter: state.session?.adapter ?? "", model: state.effectiveModel ?? "" } : null}
            busy={isBusy(state.status)}
            loading={state.loading}
            sources={ready?.sources ?? []}
            zusatz={zusatzFolgefragen}
            canInterrupt={
              state.profile?.enabled === true &&
              state.profile.capabilities.interrupt
            }
            why={why}
            onFollowUp={(prompt) => {
              speech.stopListening();
              submit(prompt);
            }}
            onSources={() => setSheet("sources")}
            links={openSession === null ? null : (files) => chatFileLinks(openSession, ports.files, files, saving, image.show)}
            attachmentHref={(id) => `#/sessions/${openSession ?? ""}/anhang/${id}`}
            attachmentSrc={openSession === null ? undefined : (id) => ports.files.attachmentUrl(id)} attachmentShow={image.show}
            saving={saving}
            onStop={() => void ports.conversation.stop()}
            copiedSeq={copy.copiedSeq} copyFailedSeq={copy.failedSeq}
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
        <p class="chat-error">{errorText(state.error)}</p>
      )}
      {image.shown !== null && ports.renderLightbox({ title: image.shown.name, onClose: image.close, download: { href: image.shown.url, name: image.shown.name }, children: <ChatZoomImage image={image.shown} /> })}
    </ChatFrame>
  );
}
