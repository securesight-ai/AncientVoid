/** Eine Unterhaltung mit nachgestelltem Hub, für die Tests in diesem Ordner. */
import type { ChatSettingsStore, ChatProfileView, SharedPosition } from "@ancientvoid/contracts";
import { createConversation } from "../../../src/features/chat/application/conversation.ts";
import type { ChatAck, ChatApi, ChatCreateInput, ChatHandoverDraft, ChatHandoverInput, ChatSessionView, ChatSteerInput, ChatTailPort } from "../../../src/features/chat/application/ports.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import type { EmittedStreamFrame } from "@ancientvoid/contracts";

export const profile: ChatProfileView = {
  enabled: true,
  adapter: "claude-lokal",
  project: "/srv/hub/chat",
  model: null,
  workspaceMode: "worktree",
  capabilities: { followUp: true, interrupt: true, images: false, files: false },
};

export const session = (overrides: Partial<ChatSessionView> = {}): ChatSessionView => ({
  id: "s1",
  title: "Ladetarife",
  status: "working",
  project: "/srv/hub/chat",
  adapter: "claude-lokal",
  model: null,
  updatedAt: "2026-12-27T10:00:00Z",
  lastSeq: 12,
  ...overrides,
});

/** Der Hub löscht eine Sitzung nicht, solange sie noch arbeitet (409). */
export const busyDelete = { ok: false, status: 409, detail: "Die Session läuft noch — erst stoppen, dann löschen." };

export const ev = (seq: number, type: string, payload: Record<string, unknown>): ChatEvent => ({
  seq,
  ts: "2026-12-27T10:00:00Z",
  sessionId: "s1",
  type,
  summary: typeof payload.text === "string" ? String(payload.text) : "",
  payload,
  blobRef: null,
});

interface Harness {
  calls: { created: string[]; create: ChatCreateInput[]; steer: { id: string; input: ChatSteerInput }[]; stop: string[]; events: { id: string; afterSeq: number }[]; blob: string[]; configure: { id: string; input: { model?: string; permissionMode?: string } }[]; handoverDraft: string[]; handover: { id: string; input: ChatHandoverInput }[]; remove: { id: string }[]; /** Was das Gerät sich für neue Gespräche merkt. */ remembered: Record<string, unknown>[] };
  push: (events: ChatEvent[]) => void;
  pushFrames: (frames: EmittedStreamFrame[]) => void;
  /** Ereignisse je Anfrage bestimmen statt fest je Gespräch. */
  onEvents: (answer: (afterSeq: number, id: string) => ChatEvent[] | Promise<ChatEvent[]>) => void;
  /** Die Sitzungsliste des Hubs — ein Test ändert sie, wie der Hub die letzte Aktivität weiterschreibt. */
  sessions: ChatSessionView[];
  conversation: ReturnType<typeof createConversation>;
}

export function harness(input: {
  /** Standort, den das Gerät zu jeder Frage liefert; ohne Angabe ist die Freigabe aus. */
  position?: SharedPosition | null;
  profile?: ChatProfileView | null;
  sessions?: ChatSessionView[];
  session?: ChatSessionView | null;
  eventsBySession?: Record<string, ChatEvent[]>;
  /** Antwort des Hubs auf eine Nachricht; ohne Angabe angenommen. */
  steerAck?: ChatAck;
  /** Antworten des Hubs auf `configure`, der Reihe nach; danach gelingt jede. */
  configureAcks?: ChatAck[];
  blobs?: Record<string, string | null>;
  interrupt?: boolean;
  /** Was das Löschen der Reihe nach zurückgibt — der Hub lehnt eine arbeitende Sitzung mit 409 ab. */
  removeOutcomes?: Array<{ ok: boolean; status?: number; detail?: string }>;
} = {}): Harness {
  const calls = { created: [] as string[], create: [] as ChatCreateInput[], steer: [] as { id: string; input: ChatSteerInput }[], stop: [] as string[], events: [] as { id: string; afterSeq: number }[], blob: [] as string[], configure: [] as { id: string; input: { model?: string; permissionMode?: string } }[], handoverDraft: [] as string[], handover: [] as { id: string; input: ChatHandoverInput }[], remove: [] as { id: string }[], remembered: [] as Record<string, unknown>[] };
  const profiles: ChatProfileView | null = input.profile === undefined ? profile : input.profile;
  const sessions = [...(input.sessions ?? [session()])];
  const eventsBySession = input.eventsBySession ?? {};
  const blobs = input.blobs ?? {};
  let eventsOf: Parameters<Harness["onEvents"]>[0] | null = null;
  let tailHandlers: { onEvents(events: ChatEvent[]): void; onFrames?: (frames: EmittedStreamFrame[]) => void } | null = null;

  const api: ChatApi = {
    sessions: async () => sessions,
    session: async (id) => (input.session === undefined ? session({ id }) : input.session),
    events: async (id, afterSeq) => {
      calls.events.push({ id, afterSeq });
      return eventsOf ? eventsOf(afterSeq, id) : (eventsBySession[id] ?? []);
    },
    blob: async (id, hash) => {
      calls.blob.push(hash);
      return blobs[hash] ?? null;
    },
    create: async (body) => {
      calls.create.push(body);
      return session({ id: "neu", lastSeq: 2 });
    },
    steer: async (id, steerInput) => {
      calls.steer.push({ id, input: steerInput });
      return input.steerAck ?? { ok: true };
    },
    configure: async (id, configureInput) => {
      calls.configure.push({ id, input: configureInput });
      return input.configureAcks?.shift() ?? { ok: true };
    },
    handoverDraft: async (id): Promise<ChatHandoverDraft> => {
      calls.handoverDraft.push(id);
      return { prompt: "Bisheriger Auftrag", adapter: "claude-lokal", model: null };
    },
    handover: async (id, handoverInput) => {
      calls.handover.push({ id, input: handoverInput });
      return session({ id: "neu", adapter: handoverInput.adapter, model: handoverInput.model, status: "idle", lastSeq: 0 });
    },
    stop: async (id) => {
      calls.stop.push(id);
      return { ok: true };
    },
    remove: async (id) => {
      calls.remove.push({ id });
      const outcome = (input.removeOutcomes ?? [{ ok: true }])[Math.min(calls.remove.length - 1, (input.removeOutcomes ?? [{ ok: true }]).length - 1)];
      if (outcome.ok) {
        const at = sessions.findIndex((one) => one.id === id);
        if (at >= 0) sessions.splice(at, 1);
      }
      return outcome;
    },
  };

  const tail: ChatTailPort = {
    open: (_sessionId, handlers) => {
      tailHandlers = handlers;
      return () => {
        tailHandlers = null;
      };
    },
  };

  const settings: ChatSettingsStore = {
    get: () => ({ model: null, permissionMode: null }),
    set: (patch) => { calls.remembered.push(patch); },
  };

  const position = input.position ?? null;
  const conversation = createConversation({
    profile: { profile: async () => profiles },
    settings,
    api,
    tail,
    clock: () => "2026-12-27T10:00:05Z",
    position: async () => position,
    onSessionCreated: (id) => calls.created.push(id),
  });

  return {
    calls,
    push: (events) => tailHandlers?.onEvents(events) ?? undefined,
    pushFrames: (frames) => tailHandlers?.onFrames?.(frames) ?? undefined,
    onEvents: (answer) => { eventsOf = answer; },
    sessions,
    conversation,
  };
}

