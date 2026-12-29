import type { ApprovalRequest, ChatProfileView } from "@ancientvoid/contracts";
import { followUpsOf, type ChatFollowUpId } from "../domain/followups.ts";
import { historyRows, type ChatHistoryRow } from "../domain/history.ts";
import { effectiveModelFromEvents } from "../domain/model.ts";
import { isBusy, statusFromSession, statusOf, type ChatStatusId } from "../domain/status.ts";
import { lastAnswerOf, transcriptOf, type ChatAnswer, type ChatEntry, type ChatEvent, type ChatQuestion } from "../domain/transcript.ts";
import { liveIsSettled, liveWithFrames, NO_LIVE, type ChatLive } from "../domain/live-text.ts";
import { splitFollowUpLine } from "../domain/followup-line.ts";
import { stripStyleMarker, withStyleMarker } from "../domain/prompt-marker.ts";
import { sourcesOf, type ChatSource } from "../domain/sources.ts";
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

/** Was eine Sitzung an Antworten enthält — die Fläche rechnet daraus Pills und Vorschläge. */
interface ChatReadyAnswer {
  answer: ChatAnswer;
  sources: ChatSource[];
  followUps: ChatFollowUpId[];
}

export interface ChatConversationState {
  profile: ChatProfileView | null;
  /** `null` = noch keine Sitzung (leerer Start); die Route ist dann `#/chat`. */
  sessionId: string | null;
  session: ChatSessionView | null;
  entries: ChatEntry[];
  /** Eigene Fragen, die der Hub noch nicht bestätigt hat — sie stehen sofort in der Fläche. */
  pending: ChatQuestion[];
  status: ChatStatusId;
  loading: boolean;
  /** true, wenn eine ausgelagerte Antwort (K5) nicht vollständig geladen werden konnte. */
  incomplete: boolean;
  history: ChatHistoryRow[];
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
  send(text: string, style: ChatStyle, attachmentIds?: readonly string[]): Promise<void>;
  configure(input: { model?: string | null; permissionMode?: string | null }): Promise<ChatAck>;
  handoverTo(adapter: string, model: string | null): Promise<ChatAck>;
  stop(): Promise<void>;
  loadHistory(): Promise<void>;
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
  /** Die App zieht ihre Adresse nach (`#/chat/<id>`); die Domäne weiß nichts über Routen. */
  onSessionCreated: (sessionId: string) => void;
}

/** Wie weit der Ereignisstrom beim Öffnen zurückgeladen wird (Plan §5). */
const EVENT_WINDOW = 2000;

type Listener = (state: ChatConversationState) => void;

export function createConversation(deps: ChatConversationDeps): ChatConversation {
  const profileClient = deps.profile;
  const settings = deps.settings;
  const api = deps.api;
  const tail = deps.tail;
  const clock = deps.clock;
  const onSessionCreated = deps.onSessionCreated;

  const listeners = new Set<Listener>();
  const events = new Map<number, ChatEvent>();
  /** Nach seq: der volle Text einer K5-ausgelagerten Antwort. */
  const blobTexts = new Map<number, string>();
  let closeTail: (() => void) | null = null;
  /** Ausgelagerte Volltexte: eine Anfrage zugleich, Fehlversuche werden nicht erneut geholt. */
  let blobFilling = false;
  const blobFailed = new Set<number>();
  let state: ChatConversationState = {
    profile: null,
    sessionId: null,
    session: null,
    entries: [],
    pending: [],
    status: "idle",
    loading: false,
    incomplete: false,
    neededApproval: false,
    lastSeq: 0,
    history: [],
    effectiveModel: null,
    error: null,
    live: NO_LIVE,
  };

  const publish = (): void => {
    for (const listener of listeners) listener(state);
  };
  const set = (patch: Partial<ChatConversationState>): void => {
    state = { ...state, ...patch };
    publish();
  };

  /** Die Ereignisform der Fläche: Fragen und Antworten, Denk- und Werkzeugzeilen nie. */
  const rebuild = (): void => {
    const ordered = [...events.values()].sort((a, b) => a.seq - b.seq);
    const entries = transcriptOf(ordered).map((entry): ChatEntry => {
      if (entry.kind !== "answer" || entry.blobRef === null) return entry;
      const whole = blobTexts.get(entry.seq);
      if (whole === undefined) return entry;
      const written = splitFollowUpLine(stripStyleMarker(whole));
      return { ...entry, text: written.text, suggestions: written.suggestions, blobRef: null };
    });
    // Eine eigene Frage gilt als bestätigt, sobald der Hub dieselbe Frage meldet.
    const asked = new Set(
      entries.filter((entry): entry is ChatQuestion => entry.kind === "question").map((entry) => entry.text.trim()),
    );
    const pending = state.pending.filter((entry) => !asked.has(entry.text.trim()));
    const missingBlob = entries.some((entry) => entry.kind === "answer" && entry.blobRef !== null);
    const fromSession = statusFromSession(state.session, "idle");
    const fromEvents = statusOf(ordered, fromSession);
    const effectiveModel = effectiveModelFromEvents(ordered);
    set({
      entries,
      effectiveModel,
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
    // Ist die fertige Antwort eingetroffen, gibt die wachsende Blase sie ab — ohne Doppelung.
    // Eine lange Antwort, deren Volltext nicht zu holen ist, gibt ebenfalls ab: sonst stünde
    // dieselbe Antwort zweimal in der Fläche, einmal abgeschnitten und einmal als gewachsener Text.
    const lastAnswer = lastAnswerOf(entries);
    const stuckAnswer = lastAnswer !== null && lastAnswer.blobRef !== null && blobFailed.has(lastAnswer.seq);
    if (liveIsSettled(state.live, entries) || stuckAnswer) set({ live: NO_LIVE });
    // K5: eine ausgelagerte Antwort, die erst später eintrifft, braucht ihren Volltext —
    // sonst steht eine angeschnittene Antwort in der Fläche. Ausgelöst wird das nur, wenn
    // wirklich noch etwas zu holen ist: sonst drehte die Fläche sich im Kreis, sobald ein
    // Volltext nicht zu holen war (Fehlversuche bleiben gemerkt, `incomplete` sagt es ehrlich).
    const openBlob = [...events.values()].some(
      (event) =>
        event.type === "assistant"
        && event.blobRef !== null
        && !blobTexts.has(event.seq)
        && !blobFailed.has(event.seq)
        && String(event.blobRef).replace(/^sha256:/, "") !== "",
    );
    if (openBlob && state.sessionId !== null && !blobFilling) {
      blobFilling = true;
      void fillBlobs(state.sessionId)
        .catch(() => undefined)
        .finally(() => {
          blobFilling = false;
          rebuild();
        });
    }
  };

  /** K5: ausgelagerte Antworten vollständig laden — ein Fehler bleibt ehrlich markiert. */
  const fillBlobs = async (sessionId: string): Promise<void> => {
    const open = [...events.values()].filter((event) => event.type === "assistant" && event.blobRef !== null);
    let failed = false;
    for (const event of open.slice(-5)) {
      const hash = String(event.blobRef).replace(/^sha256:/, "");
      if (hash === "" || blobTexts.has(event.seq) || blobFailed.has(event.seq)) continue;
      const text = await api.blob(sessionId, hash);
      if (text === null) {
        failed = true;
        blobFailed.add(event.seq);
      } else blobTexts.set(event.seq, text);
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
    blobTexts.clear();
    // Fehlversuche gelten pro Unterhaltung: ihre Nummern wiederholen sich in der nächsten.
    // Würde das Merken bleiben, bliebe eine lange Antwort dort abgeschnitten, obwohl sie holbar wäre.
    blobFailed.clear();

    if (sessionId === null) {
      set({ sessionId: null, session: null, entries: [], status: "idle", loading: false, incomplete: false, lastSeq: 0, error: null, live: NO_LIVE });
      return;
    }
    set({ sessionId, loading: true, error: null });
    const session = await api.session(sessionId);
    if (!session) {
      set({ loading: false, session: null, status: "idle", error: { key: "chat.err_session" } });
      return;
    }
    const afterSeq = Math.max(0, session.lastSeq - EVENT_WINDOW);
    const loaded = await api.events(sessionId, afterSeq, EVENT_WINDOW);
    for (const event of loaded) events.set(event.seq, event);
    set({ session, loading: false, status: statusFromSession(session, "idle") });
    await fillBlobs(sessionId);
    rebuild();
    attachTail(sessionId);
  };

  /** Das Profil holen, falls die Fläche direkt eine Sitzung geöffnet hat. */
  const ensureProfile = async (): Promise<ChatProfileView | null> => {
    if (state.profile !== null) return state.profile;
    const profile = await profileClient.profile();
    set({ profile });
    return profile;
  };

  const scope = () =>
    state.profile && state.profile.enabled
      ? { adapter: state.profile.adapter, project: state.profile.project }
      : null;

  const loadHistory = async (): Promise<void> => {
    const list = await api.sessions();
    set({ history: historyRows(list, scope()) });
  };

  const start = async (sessionId: string | null): Promise<void> => {
    const profile = await profileClient.profile();
    set({ profile });
    await loadHistory();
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
    if (state.sessionId === null) {
      const chosen = settings.get();
      const created = await api.create({
        adapter: profile.adapter,
        project: profile.project,
        prompt: withStyleMarker(body, style),
        attachmentIds,
        model: chosen.model ?? profile.model,
        permissionMode: chosen.permissionMode,
      });
      const id = "id" in created ? created.id : null;
      if (id === null) {
        set({ error: { key: "chat.err_create", detail: "detail" in created ? created.detail : undefined } });
        return;
      }
      onSessionCreated(id);
      await openSession(id);
      return;
    }
    const current = statusOf([...events.values()], statusFromSession(state.session, "idle"));
    const ack = await api.steer(state.sessionId, {
      text: withStyleMarker(body, style),
      attachmentIds,
      ...(isBusy(current) ? { queue: true } : {}),
    });
    if (!ack.ok) {
      set({ error: { key: "chat.err_send", detail: ack.detail } });
      return;
    }
    state.pending = [...state.pending, { kind: "question", seq: Number.MAX_SAFE_INTEGER, ts: clock(), text: body, attachments: [] }];
    publish();
  };

  const configure = async (input: { model?: string | null; permissionMode?: string | null }): Promise<ChatAck> => {
    settings.set(input);
    if (state.sessionId === null) return { ok: true };
    const apiInput: { model?: string; permissionMode?: string } = {};
    if (typeof input.model === "string" && input.model !== "") apiInput.model = input.model;
    if (typeof input.permissionMode === "string" && input.permissionMode !== "") apiInput.permissionMode = input.permissionMode;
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

  const ready = (): ChatReadyAnswer | null => {
    let answer: ChatAnswer | null = null;
    let question: ChatQuestion | null = null;
    for (let i = state.entries.length - 1; i >= 0; i -= 1) {
      const entry = state.entries[i];
      if (!answer && entry?.kind === "answer") answer = entry;
      else if (answer && entry?.kind === "question") {
        question = entry;
        break;
      }
    }
    if (!answer) return null;
    const sources = sourcesOf(answer.text);
    return { answer, sources, followUps: followUpsOf(answer, question, sources.length) };
  };

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    openSession,
    send,
    configure,
    handoverTo,
    stop,
    loadHistory,
    approvals: async (sessionId: string) => {
      return api.approvals(sessionId);
    },
    close: () => {
      closeTail?.();
      closeTail = null;
    },
    ready,
  };
}
