import type { ChatAck, ChatApi, ChatSessionView, ChatSettingsStore } from "./ports.ts";

interface RuntimeDeps {
  api: ChatApi;
  settings: ChatSettingsStore;
  state: () => { sessionId: string | null };
  set(next: { error?: { key: string; detail?: string } | null; session?: ChatSessionView; startEffort?: string | null }): void;
  openSession(id: string): Promise<void>;
  onSessionCreated(id: string): void;
}

const failure = (key: string, detail: string | undefined) => ({ key, ...(detail === undefined ? {} : { detail }) });

/** Womit das Gespräch läuft: Modell, Rechte und Denkstufe ändern oder es an ein anderes Harness übergeben. */
export function createRuntimeActions({ api, settings, state, set, openSession, onSessionCreated }: RuntimeDeps) {
  const configure = async (input: { model?: string | null; permissionMode?: string | null; effort?: string | null }): Promise<ChatAck> => {
    settings.set({ model: input.model, permissionMode: input.permissionMode }); // effort bleibt gesprächsbezogen
    const { sessionId } = state();
    if (sessionId === null) {
      if (input.effort !== undefined) set({ startEffort: input.effort || null });
      return { ok: true };
    }
    const apiInput: { model?: string; permissionMode?: string; effort?: string | null } = {};
    if (typeof input.model === "string" && input.model !== "") apiInput.model = input.model;
    if (typeof input.permissionMode === "string" && input.permissionMode !== "") apiInput.permissionMode = input.permissionMode;
    if (input.effort !== undefined) apiInput.effort = input.effort === "" ? null : input.effort;
    if (Object.keys(apiInput).length === 0) return { ok: true };
    const ack = await api.configure(sessionId, apiInput);
    if (!ack.ok) {
      set({ error: failure("chat.settings_failed", ack.detail) });
      return ack;
    }
    const session = await api.session(sessionId);
    set({ error: null, ...(session ? { session } : {}) });
    return ack;
  };

  const handoverTo = async (adapter: string, model: string | null): Promise<ChatAck> => {
    const { sessionId } = state();
    if (sessionId === null) return { ok: false, detail: "no session" };
    try {
      const draft = await api.handoverDraft(sessionId);
      const result = await api.handover(sessionId, { adapter, model, prompt: draft.prompt });
      if (!("id" in result)) {
        set({ error: failure("chat.runtime_handover_failed", result.detail) });
        return result;
      }
      onSessionCreated(result.id);
      await openSession(result.id);
      return { ok: true };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      set({ error: failure("chat.runtime_handover_failed", detail) });
      return { ok: false, detail };
    }
  };

  return { configure, handoverTo };
}
