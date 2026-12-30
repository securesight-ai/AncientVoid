import type { ApprovalRequest, ChatProfileView, SharedPosition } from "@ancientvoid/contracts";
import type { ChatHistoryRow } from "../domain/history.ts";
import { createHistoryStore } from "./history-store.ts";
import { effectiveModelFromEvents } from "../domain/model.ts";
import { compactingSince, isBusy, NO_WORK, statusFromSession, statusOf, workOf, type ChatStatusId, type ChatWork } from "../domain/status.ts";
import { lastAnswerOf, transcriptOf, type ChatAnswer, type ChatEntry, type ChatEvent, type ChatQuestion } from "../domain/transcript.ts";
import { liveIsSettled, liveWithFrames, NO_LIVE, type ChatLive } from "../domain/live-text.ts";
import { chatPlanOf, type ChatPlan } from "../domain/plan.ts";
import { createOffloadedTexts, offloadedOf } from "./offloaded-texts.ts";
import { finishEntries, readyAnswerOf, type ChatReadyAnswer } from "./surface-entries.ts";
import { pendingReviewTimer, splitFollowUpLine } from "@ancientvoid/contracts";
import { stripStyleMarker, withStyleMarker } from "../domain/prompt-marker.ts";
import type { ChatStyle } from "../domain/start.ts";
import type { ChatAck, ChatApi, ChatHandoverDraft, ChatHandoverInput, ChatProfileClient, ChatSessionView, ChatSettingsStore, ChatTailPort } from "./ports.ts";

/**
 * Chat-Fassade WP3 — die Unterhaltung.
 *
 * Sie ist der einzige Ort, der Hub-Zugänge benutzt, und sie kennt nur Ports. Was sie tut:
 * Sitzung laden, Ereignisfenster holen, die lebende Leitung anschließen, Frage senden und
 * den Zustand berechnen, den die Fläche anzeigt. Sie weiß nichts über HTTP, WebSocket oder
 * `localStorage` und entscheidet nie über Aussehen.
 */

export interface ChatConversationState {
  profile: ChatProfileView | null;
  /** `null` = noch keine Sitzung (leerer Start); die Route ist dann `#/chat`. */
  sessionId: string | null;
  session: ChatSessionView | null;
  entries: ChatEntry[];
  /** ADR-0180: die To-do-Liste zur laufenden Aufgabe; null, wenn es nichts zu zeigen gibt. */
  plan: ChatPlan | null;
  /** ADR-0193: Frist des Review-Timers im Hub; null, wenn keiner läuft. */ reviewDue: string | null;
  /** Eigene Fragen, die der Hub noch nicht bestätigt hat — sie stehen sofort in der Fläche. */
  pending: ChatQuestion[];
  status: ChatStatusId;
  /** Seit wann die Zusammenfassung läuft; fehlt das Feld, läuft keine. */ compactingSince?: string | null;
  /** Was der letzte Zug nachweislich getan hat — für „Woher diese Antwort?“. */
  work: ChatWork;
  loading: boolean;
  /** true, wenn eine ausgelagerte Antwort (K5) nicht vollständig geladen werden konnte. */
  incomplete: boolean;
  history: ChatHistoryRow[]; archiv: ChatHistoryRow[];
  /** Brauchte diese Sitzung auf dem Weg eine Freigabe? (Herkunft, nicht Werkzeugprotokoll.) */
  neededApproval: boolean;
  /** Jüngste gesehene Ereignis-Nummer — die Freigabekarte lädt bei jeder Änderung nach. */
  lastSeq: number;
  /** Das Modell, das der Harness tatsächlich gemeldet hat. */
  effectiveModel: string | null;
  /** Ein ehrlicher Fehler als Katalogschlüssel, nie ein ausgedachter Assistententext. */
  error: { key: string; detail?: string } | null;
  /** Der Teiltext des Antwortblocks, der schon feststeht — die wachsende Antwort. */
  live: ChatLive;
}

export interface ChatConversation {
  state(): ChatConversationState;
  subscribe(listener: (state: ChatConversationState) => void): () => void;
  /** Profil holen und, wenn die Route eine Sitzung nennt, diese laden. */
  start(sessionId: string | null): Promise<void>;
  openSession(sessionId: string | null): Promise<void>;
  /** Eine Nachricht vor dem geladenen Fenster nachholen, lückenlos bis dorthin (Sprung aus der Suche, ADR-0191). */
  reach(seq: number): Promise<void>;
  send(text: string, style: ChatStyle, attachmentIds?: readonly string[]): Promise<void>;
  configure(input: { model?: string | null; permissionMode?: string | null; effort?: string | null }): Promise<ChatAck>;
  handoverTo(adapter: string, model: string | null): Promise<ChatAck>;
  stop(): Promise<void>;
  loadHistory(): Promise<void>;
  /** Ein Gespräch aus dem Verlauf löschen — nur auf Wunsch des Menschen. */
  removeSession(sessionId: string): Promise<ChatAck>;
  /** Die lebende Leitung zumachen (die Fläche tut das beim Verlassen). */
  close(): void;
  /** Offene Freigaben dieser Sitzung — nur die Karte zeigt sie, nie ein Tool-Log. */
  approvals(sessionId: string): Promise<ApprovalRequest[]>;
  /** Das Fertige zur letzten Antwort: Quellen und Folgefragen. */
  ready(): ChatReadyAnswer | null;
}

export interface ChatConversationDeps {
  profile: ChatProfileClient;
  settings: ChatSettingsStore;
  api: ChatApi;
  tail: ChatTailPort;
  clock: () => string;
  /** Standort zu dieser Frage (ADR-0193): `null` = Freigabe aus, `undefined` = gerade keiner zu bekommen. */
  position: () => Promise<SharedPosition | null | undefined>;
  /** Die App zieht ihre Adresse nach (`#/chat/<id>`); die Domäne weiß nichts über Routen. */
  onSessionCreated: (sessionId: string) => void;
}

/** Wie weit der Ereignisstrom beim Öffnen zurückgeladen wird (Plan §5). */
const EVENT_WINDOW = 2000;
/** So viel Verlauf steht vor einer nachgeholten Nachricht, damit sie nicht am Rand klebt. */
const REACH_LEAD = 200;

type Listener = (state: ChatConversationState) => void;

export function createConversation(deps: ChatConversationDeps): ChatConversation {
  const { profile: profileClient, settings, api, tail, clock, position, onSessionCreated } = deps;

  const listeners = new Set<Listener>();
  const events = new Map<number, ChatEvent>();
  /** Nach seq: der volle Text einer K5-ausgelagerten Antwort (K5, eine Unterhaltung lang). */
  const offloaded = createOffloadedTexts();
  let closeTail: (() => void) | null = null;
  /** Ausgelagerte Volltexte: eine Anfrage zugleich, Fehlversuche werden nicht erneut geholt. */
  let blobFilling = false;
  let state: ChatConversationState = {
    profile: null,
    sessionId: null,
    session: null,
    entries: [],
    plan: null, reviewDue: null,
    pending: [],
    status: "idle",
    work: NO_WORK,
    loading: false,
    incomplete: false,
    neededApproval: false,
    lastSeq: 0,
    history: [],
    archiv: [],
    effectiveModel: null,
    error: null,
    live: NO_LIVE,
  };

  const publish = (): void => { for (const listener of listeners) listener(state); };
  const set = (patch: Partial<ChatConversationState>): void => {
    state = { ...state, ...patch };
    publish();
  };

  /** Die Ereignisform der Fläche: Fragen und Antworten, Denk- und Werkzeugzeilen nie. */
  const rebuild = (): void => {
    const ordered = [...events.values()].sort((a, b) => a.seq - b.seq);
    const entries = finishEntries(transcriptOf(ordered), (seq) => offloaded.text(seq));
    // Eine eigene Frage gilt als bestätigt, sobald der Hub dieselbe Frage meldet.
    const asked = new Set(
      entries.filter((entry): entry is ChatQuestion => entry.kind === "question").map((entry) => entry.text.trim()),
    );
    const pending = state.pending.filter((entry) => !asked.has(entry.text.trim()));
    const missingBlob = entries.some((entry) => Boolean(entry.blobRef));
    const fromSession = statusFromSession(state.session, "idle");
    const fromEvents = statusOf(ordered, fromSession);
    const effectiveModel = effectiveModelFromEvents(ordered);
    set({
      entries,
      plan: chatPlanOf(ordered), reviewDue: pendingReviewTimer(ordered),
      effectiveModel, compactingSince: fromEvents === "compacting" ? compactingSince(ordered) : null,
      work: workOf(ordered),
      pending,
      neededApproval: ordered.some((event) => event.type === "gate"),
      lastSeq: ordered.length > 0 ? (ordered[ordered.length - 1]?.seq ?? 0) : 0,
      incomplete: missingBlob,
      // Ein gelaufener Gate-Eintrag darf eine gestoppte Sitzung nicht wieder als wartend zeigen.
      // Dagegen ist der Sitzungsstatus beim Eintreffen eines neuen Gates oft noch alt (working/idle);
      // das frische Gate gewinnt und blendet die Freigabekarte ein.
      status:
        fromEvents === "approval" && ["stopped", "interrupted", "error"].includes(String(state.session?.status ?? ""))
          ? fromSession
          : fromEvents,
    });
    // Ist die fertige Antwort eingetroffen, gibt die wachsende Blase sie ab — ohne Doppelung.
    // Eine lange Antwort, deren Volltext nicht zu holen ist, gibt ebenfalls ab: sonst stünde
    // dieselbe Antwort zweimal in der Fläche, einmal abgeschnitten und einmal als gewachsener Text.
    const lastAnswer = lastAnswerOf(entries);
    const stuckAnswer = lastAnswer !== null && lastAnswer.blobRef !== null && offloaded.failed(lastAnswer.seq);
    if (liveIsSettled(state.live, entries) || stuckAnswer) set({ live: NO_LIVE });
    // K5: eine ausgelagerte Antwort, die erst später eintrifft, braucht ihren Volltext —
    // sonst steht eine angeschnittene Antwort in der Fläche. Ausgelöst wird das nur, wenn
    // wirklich noch etwas zu holen ist: sonst drehte die Fläche sich im Kreis, sobald ein
    // Volltext nicht zu holen war (Fehlversuche bleiben gemerkt, `incomplete` sagt es ehrlich).
    if (offloaded.worthFetching(events.values()) && state.sessionId !== null && !blobFilling) {
      blobFilling = true;
      void fillBlobs(state.sessionId)
        .catch(() => undefined)
        .finally(() => {
          blobFilling = false;
          rebuild();
        });
    }
  };

  /** K5: ausgelagerte Nachrichten vollständig laden, die jüngsten oder genau eine — ein Fehler bleibt ehrlich markiert. */
  const fillBlobs = async (sessionId: string, only?: number): Promise<void> => {
    const open = offloaded.loadable(events.values()).filter((event) => only === undefined || event.seq === only);
    let failed = false;
    for (const event of open.slice(-5)) {
      const text = await api.blob(sessionId, offloadedOf(event));
      if (text === null) {
        failed = true;
        offloaded.markFailed(event.seq);
      } else offloaded.remember(event.seq, text);
    }
    if (failed) set({ error: state.error ?? { key: "chat.err_incomplete" } });
  };

  const attachTail = (sessionId: string): void => {
    closeTail?.();
    closeTail = tail.open(sessionId, {
      onEvents: (incoming) => {
        for (const event of incoming) events.set(event.seq, event);
        rebuild();
      },
      onFrames: (frames) => {
        const next = liveWithFrames(state.live, frames);
        if (next.text === state.live.text && next.turnId === state.live.turnId) return;
        set({ live: next });
      },
      onState: (connection) => {
        if (connection !== "live") return;
        void fillBlobs(sessionId).then(rebuild);
      },
    });
  };

  const openSession = async (sessionId: string | null): Promise<void> => {
    await ensureProfile();
    closeTail?.();
    closeTail = null;
    events.clear();
    // Volltexte und Fehlversuche gelten pro Unterhaltung: ihre Ereignisnummern wiederholen sich.
    // Bliebe das Merken zurück, schnitte es eine holbare Antwort in der nächsten ab.
    offloaded.clear();

    if (sessionId === null) {
      set({ sessionId: null, session: null, entries: [], plan: null, status: "idle", work: NO_WORK, loading: false, incomplete: false, lastSeq: 0, error: null, live: NO_LIVE });
      return;
    }
    set({ sessionId, loading: true, error: null });
    const session = await api.session(sessionId);
    // Wer Treffer schnell durchklickt, ist schon weiter: Eine späte Antwort gehört nicht in das neue Gespräch.
    if (state.sessionId !== sessionId) return;
    if (!session) {
      set({ loading: false, session: null, status: "idle", error: { key: "chat.err_session" } });
      return;
    }
    const afterSeq = Math.max(0, session.lastSeq - EVENT_WINDOW);
    const loaded = await api.events(sessionId, afterSeq, EVENT_WINDOW);
    if (state.sessionId !== sessionId) return;
    for (const event of loaded) events.set(event.seq, event);
    set({ session, status: statusFromSession(session, "idle") });
    await fillBlobs(sessionId);
    if (state.sessionId !== sessionId) return;
    rebuild();
    set({ loading: false });
    attachTail(sessionId);
  };

  const reach = async (seq: number): Promise<void> => {
    const sessionId = state.sessionId;
    const first = [...events.keys()].reduce((low, one) => Math.min(low, one), Infinity);
    if (sessionId === null) return;
    for (let after = Math.max(0, seq - REACH_LEAD); seq < first && after < first - 1; ) {
      const page = await api.events(sessionId, after, EVENT_WINDOW);
      if (state.sessionId !== sessionId) return;
      if (page.length === 0) break;
      for (const event of page) events.set(event.seq, event);
      after = Math.max(...page.map((event) => event.seq));
    }
    // Der Sprung braucht den ganzen Text, sonst fehlt das gesuchte Wort in der langen Nachricht.
    await fillBlobs(sessionId, seq);
    if (state.sessionId === sessionId) rebuild();
  };

  /** Das Profil holen, falls die Fläche direkt eine Sitzung geöffnet hat. */
  const ensureProfile = async (): Promise<ChatProfileView | null> => {
    if (state.profile !== null) return state.profile;
    const profile = await profileClient.profile();
    set({ profile });
    return profile;
  };

  const history = createHistoryStore({ api, profile: () => state.profile, set, closeOpen: async (id) => { if (state.sessionId === id) await openSession(null); } });

  const start = async (sessionId: string | null): Promise<void> => {
    const profile = await profileClient.profile();
    set({ profile });
    await history.load();
    if (sessionId !== null) await openSession(sessionId);
  };

  const send = async (text: string, style: ChatStyle, attachmentIds: readonly string[] = []): Promise<void> => {
    const body = text.trim();
    if (body === "") return;
    const profile = await ensureProfile();
    if (!profile || !profile.enabled) {
      set({ error: { key: "chat.off" } });
      return;
    }
    // Eine neue Frage schließt die wachsende Blase der vorigen Antwort ab.
    set({ error: null, live: NO_LIVE });
    const here = await position();
    if (state.sessionId === null) {
      const chosen = settings.get();
      const created = await api.create({
        adapter: profile.adapter,
        project: profile.project,
        prompt: withStyleMarker(body, style),
        attachmentIds,
        model: chosen.model ?? profile.model,
        permissionMode: chosen.permissionMode,
        ...(here ? { position: here } : {}),
      });
      const id = "id" in created ? created.id : null;
      if (id === null) {
        set({ error: { key: "chat.err_create", detail: "detail" in created ? created.detail : undefined } });
        return;
      }
      onSessionCreated(id);
      // Die Liste zeigt das neue Gespräch sofort — sonst fehlt es dort bis zum nächsten Laden.
      await history.load();
      await openSession(id);
      return;
    }
    const current = statusOf([...events.values()], statusFromSession(state.session, "idle"));
    const ack = await api.steer(state.sessionId, {
      text: withStyleMarker(body, style),
      attachmentIds,
      ...(isBusy(current) ? { queue: true } : {}),
      ...(here === undefined ? {} : { position: here }),
    });
    if (!ack.ok) {
      set({ error: { key: "chat.err_send", detail: ack.detail } });
      return;
    }
    state.pending = [...state.pending, { kind: "question", seq: Number.MAX_SAFE_INTEGER, ts: clock(), text: body, attachments: [] }];
    publish();
  };

  const configure = async (input: { model?: string | null; permissionMode?: string | null; effort?: string | null }): Promise<ChatAck> => {
    settings.set({ model: input.model, permissionMode: input.permissionMode }); // effort bleibt gesprächsbezogen
    if (state.sessionId === null) return { ok: true };
    const apiInput: { model?: string; permissionMode?: string; effort?: string | null } = {};
    if (typeof input.model === "string" && input.model !== "") apiInput.model = input.model;
    if (typeof input.permissionMode === "string" && input.permissionMode !== "") apiInput.permissionMode = input.permissionMode;
    if (input.effort !== undefined) apiInput.effort = input.effort === "" ? null : input.effort;
    if (Object.keys(apiInput).length === 0) return { ok: true };
    const ack = await api.configure(state.sessionId, apiInput);
    if (!ack.ok) {
      set({ error: { key: "chat.settings_failed", detail: ack.detail } });
      return ack;
    }
    const session = await api.session(state.sessionId);
    if (session) set({ session });
    return ack;
  };

  const handoverTo = async (adapter: string, model: string | null): Promise<ChatAck> => {
    if (state.sessionId === null) return { ok: false, detail: "no session" };
    try {
      const draft = await api.handoverDraft(state.sessionId);
      const result = await api.handover(state.sessionId, { adapter, model, prompt: draft.prompt });
      if (!("id" in result)) {
        set({ error: { key: "chat.runtime_handover_failed", detail: result.detail } });
        return result;
      }
      onSessionCreated(result.id);
      await openSession(result.id);
      return { ok: true };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      set({ error: { key: "chat.runtime_handover_failed", detail } });
      return { ok: false, detail };
    }
  };

  const stop = async (): Promise<void> => {
    const profile = await ensureProfile();
    if (!profile || !profile.enabled || !profile.capabilities.interrupt || state.sessionId === null) return;
    const ack = await api.stop(state.sessionId);
    if (!ack.ok) set({ error: { key: "chat.err_stop", detail: ack.detail } });
  };

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    openSession,
    reach,
    send,
    configure,
    handoverTo,
    stop,
    loadHistory: () => history.load(),
    removeSession: (sessionId) => history.remove(sessionId),
    approvals: async (sessionId: string) => {
      return api.approvals(sessionId);
    },
    close: () => {
      closeTail?.();
      closeTail = null;
    },
    ready: () => readyAnswerOf(state.entries),
  };
}
