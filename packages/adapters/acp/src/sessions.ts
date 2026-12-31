import { createLivePump, type AdapterContext, type WorkerProcess } from "@ancientvoid/contracts";
import { JsonRpcConnection as AcpConnection, RpcError } from "@ancientvoid/adapter-jsonrpc";
import { UpdateMapper, type SessionUpdate } from "./normalize.ts";
import { PROTOCOL_VERSION } from "./config.ts";
import type { AcpCore, AgentSession, SessionModels, ToolCallInfo } from "./config.ts";
import type { AcpTurns } from "./turns.ts";

export function createSessions(k: AcpCore, t: AcpTurns) {
  const { cfg, label, command, env, sessions, dormant } = k;
  const { emitAll, armStuckWatch, armTrailingFlush, decidePermission, announce, newSession, selectEffort, selectModel, drainQueue, answerElicitation } = t;

  function connect(sessionId: string, proc: WorkerProcess, ctx: AdapterContext): AgentSession {
    const live = ctx.stream ? createLivePump((f) => ctx.stream?.(f)) : undefined;
    const state: AgentSession = { proc, conn: null as unknown as AcpConnection, acpSessionId: null, busy: false, mapper: new UpdateMapper(label, live), healthy: true, images: false, calls: new Map(), activeTools: new Set(), configOptions: undefined, onConfig: null, turnSeq: 0, replay: false, stuckTimer: null, trailingFlush: null, pendingPermissions: 0, queued: [] };
    state.conn = new AcpConnection((line) => proc.write(line), {
      onNotification: (method, params) => {
        if (method === "_omp/compaction/start" || method === "_omp/compaction/end") {
          const progress = params as { sessionId?: unknown; reason?: unknown; aborted?: unknown; skipped?: unknown; errorMessage?: unknown; willRetry?: unknown; tokensBefore?: unknown } | null;
          if (!progress?.sessionId || progress.sessionId !== state.acpSessionId || state.replay) return;
          armStuckWatch(state, ctx);
          const started = method === "_omp/compaction/start";
          const error = typeof progress.errorMessage === "string" ? progress.errorMessage.trim().slice(0, 130) : "";
          const failed = progress.aborted === true || progress.skipped === true || !!error;
          const outcome = started ? "Kontext wird komprimiert"
            : error ? `Komprimierung fehlgeschlagen: ${error}`
            : progress.aborted === true ? "Komprimierung abgebrochen"
            : progress.skipped === true ? "Komprimierung übersprungen"
            : "Kontext komprimiert";
          ctx.emit({
            type: "system",
            summary: `${label}: ${outcome}`.slice(0, 200),
            payload: {
              kind: started ? "acp.compaction_start" : "acp.compaction_end",
              ...(typeof progress.reason === "string" ? { reason: progress.reason.slice(0, 60) } : {}),
              ...(typeof progress.tokensBefore === "number" && Number.isSafeInteger(progress.tokensBefore) && progress.tokensBefore >= 0 ? { tokensBefore: progress.tokensBefore } : {}),
              ...(failed && !started ? { success: false } : {}),
              ...(progress.willRetry === true ? { willRetry: true } : {}),
            },
          });
          return;
        }
        if (method !== "session/update") return;
        armStuckWatch(state, ctx); // BUG-0032: an update is activity
        armTrailingFlush(state, ctx); // BUG-0293: update gesehen — gepufferten Text ohne Prompt-Trigger ausliefern
        const update = (params as { update?: SessionUpdate }).update;
        if (!update) return;
        if (update.sessionUpdate === "config_option_update") {
          state.configOptions = (update as { configOptions?: SessionModels["configOptions"] }).configOptions;
          state.onConfig?.();
          return;
        }
        if ((update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") && typeof update.toolCallId === "string") {
          if (!state.replay) {
            const running = update.status === "pending" || update.status === "in_progress";
            const terminal = update.status === "completed" || update.status === "failed";
            if (running) state.activeTools.add(update.toolCallId);
            if (terminal) state.activeTools.delete(update.toolCallId);
            if (running || terminal) ctx.activity?.({ id: `tool:${update.toolCallId}`, kind: "tool", state: running ? "running" : update.status === "failed" ? "failed" : "completed", ...(update.title ? { label: update.title.slice(0, 160) } : {}) });
          }
          const known = state.calls.get(update.toolCallId) ?? {};
          const u = update as ToolCallInfo;
          state.calls.set(update.toolCallId, { ...known, ...(u.title ? { title: u.title } : {}), ...(u.kind ? { kind: u.kind } : {}), ...(u.rawInput !== undefined ? { rawInput: u.rawInput } : {}) });
          if (state.calls.size > 200) state.calls.delete(state.calls.keys().next().value!);
        }
        // BUG-0036: a re-loaded session arrives as update notifications —
        // they are history, not news; nothing to emit while replaying.
        if (!state.replay) emitAll(ctx, state.mapper.map(update));
      },
      onRequest: async (method, params) => {
        if (method === "session/request_permission") {
          armStuckWatch(state, ctx); // BUG-0032: asking is activity, and the answer may take hours
          state.pendingPermissions++;
          try {
            return await decidePermission(state, ctx, params);
          } finally {
            state.pendingPermissions--;
          }
        }
        if (method === "elicitation/create") {
          armStuckWatch(state, ctx);
          state.pendingPermissions++;
          try {
            return await answerElicitation(ctx, params as { mode?: unknown; message?: unknown; requestedSchema?: unknown; toolCallId?: unknown });
          } finally {
            state.pendingPermissions--;
          }
        }
        throw new RpcError(-32601, `${method} wird vom Hub nicht angeboten`);
      },
      // A prompt sent by the hub before a restart ends here — the turn is over.
      onStrayResult: (result) => {
        if (result && typeof result === "object" && "stopReason" in result) {
          emitAll(ctx, state.mapper.flush());
          state.busy = false;
          ctx.turn?.("idle");
          drainQueue(state, ctx);
        }
      },
      onNoise: (line) => ctx.log("debug", `${label}: non-JSON output`, { line: line.slice(0, 300) }),
    });
    proc.onStdout((chunk) => state.conn.feed(chunk));
    proc.onExit((code) => {
      state.healthy = false;
      if (state.stuckTimer) clearTimeout(state.stuckTimer);
      state.conn.failAll(`${label}-Prozess beendet (Code ${code ?? "?"})`);
      emitAll(ctx, state.mapper.flush());
      live?.close();
      if (code !== 0 && code !== null) ctx.emit({ type: "system", summary: `${label}: process exited with code ${code}`, payload: { code } });
      if (state.busy) {
        state.busy = false;
        // The worker monitor classifies this loss; a dead process is no turn completion.
      }
      if (state.queued.length) {
        ctx.emit({ type: "system", summary: `${label}: ${state.queued.length} wartende Nachricht(en) verworfen — Agent-Prozess beendet`, payload: { kind: "acp.queued_dropped", count: state.queued.length } });
        state.queued = [];
      }
      if (sessions.get(sessionId) === state) {
        sessions.delete(sessionId);
        // EPIC-P35: endet der Agent zwischen Zügen von selbst (opencode acp
        // tat das nach dem geladenen Zug, live 07.11.2026), bleibt die Session
        // weckbar (BUG-0060-Weg): der nächste Prompt startet den Agenten und
        // lädt die Konversation — statt „Session neu starten“.
        if (state.acpSessionId && !state.stopping) {
          dormant.set(sessionId, { native: state.acpSessionId });
          ctx.emit({ type: "system", summary: `${label}: Agent-Prozess beendet — startet mit dem nächsten Prompt erneut`, payload: { kind: "acp.dormant_exit", nativeSessionId: state.acpSessionId } });
        }
      }
    });
    sessions.set(sessionId, state);
    return state;
  }

  async function initialize(state: AgentSession): Promise<{ loadSession: boolean; resume: boolean }> {
    const init = (await state.conn.request(
      "initialize",
      { protocolVersion: PROTOCOL_VERSION, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } }, clientInfo: { name: "ancientvoid-hub", version: "0.1.0" } },
      cfg.startupTimeoutMs,
    )) as { agentCapabilities?: { loadSession?: boolean; sessionCapabilities?: { resume?: unknown }; promptCapabilities?: { image?: boolean } } };
    state.images = init.agentCapabilities?.promptCapabilities?.image === true;
    return { loadSession: init.agentCapabilities?.loadSession === true, resume: Boolean(init.agentCapabilities?.sessionCapabilities?.resume) };
  }

  /** `session/load`; ohne `emit` bleibt die erneut gemeldete Unterhaltung still (BUG-0036). */
  async function loadNative(state: AgentSession, ctx: AdapterContext, native: string, emit = false): Promise<SessionModels> {
    if (!emit) state.replay = true;
    try {
      return ((await state.conn.request("session/load", { sessionId: native, cwd: ctx.workdir, mcpServers: [] }, cfg.startupTimeoutMs)) ?? {}) as SessionModels;
    } finally {
      state.replay = false;
      const buffered = state.mapper.flush();
      if (emit) emitAll(ctx, buffered);
    }
  }

  /**
   * sim/P0081: Nach einem Hub-Neustart ist das Angebot des übernommenen Agenten unbekannt, nach einem Engine-Wechsel
   * veraltet. Der laufende Prozess lädt seine Unterhaltung neu und nennt es dabei; `model` stellt ihr Modell wieder ein (ADR-0041).
   */
  async function reloadOffer(state: AgentSession, ctx: AdapterContext, model?: string | null): Promise<void> {
    const native = state.acpSessionId!;
    state.offered = await loadNative(state, ctx, native);
    state.configOptions = undefined;
    if (model) await selectModel(state, ctx, native, state.offered, model, false);
  }

  /** BUG-0036: load/resume a native session with the replay silenced —
   * the agent re-notifies the loaded conversation; the hub's tail already
   * has it. Returns "unsupported" when the agent cannot load at all.
   * BUG-0039: `emit` flips it for adoptions — an observed session's
   * history exists only in this replay, so it must reach the stream.
   * BUG-0126: "lost" — the agent no longer knows THIS id (maki live
   * 2026-11-11: „Resource not found: not found: <id>"); the event says so,
   * the caller continues with a fresh context instead of bricking. */
  async function resumeNative(state: AgentSession, ctx: AdapterContext, native: string, canLoad: boolean, emit = false, model?: string): Promise<"loaded" | "unsupported" | "lost"> {
    if (!canLoad) return "unsupported";
    let loaded: SessionModels;
    try {
      loaded = await loadNative(state, ctx, native, emit);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      if (!/not found/i.test(text)) throw err;
      ctx.emit({
        type: "system",
        summary: `${label}: Session ${native.slice(0, 8)}… beim Agenten nicht mehr vorhanden — neuer Kontext`,
        payload: { kind: "acp.context_lost", lostSessionId: native, cause: text },
      });
      return "lost";
    }
    state.acpSessionId = native;
    announce(ctx, native);
    state.offered = loaded;
    // ADR-0041: a loaded session runs on whatever model it used last — maki fell back to one the account may not
    // use (403 on the first prompt, live 2026-10-28). The configured model is applied; if it is not on offer,
    // that is said and the session keeps its own (unlike a new session, nothing is refused here).
    if (model) await selectModel(state, ctx, native, loaded, model, false);
    return "loaded";
  }

  async function spawnAgent(ctx: AdapterContext, extraEnv?: Record<string, string>): Promise<WorkerProcess> {
    return ctx.spawnWorker(command!, { stdin: "pipe", persistent: true, env: { ...env, ...extraEnv } });
  }

  /** Start the agent of a dormant session and load its conversation (the former eager recover). */
  async function wake(sessionId: string, ctx: AdapterContext): Promise<AgentSession> {
    const entry = dormant.get(sessionId);
    if (!entry) throw new Error(`${label}: keine schlafende Session`);
    const proc = await spawnAgent(ctx);
    const state = connect(sessionId, proc, ctx);
    try {
      const caps = await initialize(state);
      // BUG-0036: resumeNative silences the load replay; an agent without
      // load support starts a fresh context, visibly.
      // ADR-0061: the session's own model (hub record) before the registration's default.
      const model = ctx.model ?? cfg.model;
      const outcome = await resumeNative(state, ctx, entry.native, caps.loadSession, false, model);
      if (outcome === "unsupported" && caps.resume) {
        state.replay = true;
        try {
          await state.conn.request("session/resume", { sessionId: entry.native, cwd: ctx.workdir, mcpServers: [] }, cfg.startupTimeoutMs);
        } finally {
          state.replay = false;
          state.mapper.flush();
        }
        state.acpSessionId = entry.native;
        announce(ctx, entry.native);
      } else if (outcome !== "loaded") {
        // BUG-0126: "lost" said its own, precise event above — a fresh
        // native session follows; the next prompt is not bricked.
        if (outcome === "unsupported") {
          ctx.emit({ type: "system", summary: `${label}: Agent kann Sessions nicht laden — neuer Kontext`, payload: { kind: "acp.context_lost" } });
        }
        await newSession(state, ctx, model);
      }
      if (ctx.effort) await selectEffort(state, ctx, ctx.effort);
    } catch (err) {
      await proc.kill("SIGTERM");
      sessions.delete(sessionId);
      throw err;
    }
    dormant.delete(sessionId);
    return state;
  }

  /**
   * sim/P0081: ein frischer Prozess für dieselbe Unterhaltung — nur im Leerlauf, und erst nach dem Ende des alten: Der Hub
   * wertet das Ende eines Agenten während eines Zuges als Abbruch.
   */
  async function renew(sessionId: string, state: AgentSession, ctx: AdapterContext): Promise<AgentSession> {
    dormant.set(sessionId, { native: state.acpSessionId! });
    state.stopping = true;
    sessions.delete(sessionId);
    await state.proc.kill("SIGTERM");
    await state.proc.kill("SIGKILL");
    await state.proc.exited();
    ctx.emit({ type: "system", summary: `${label}: Agent mit aktuellem Stand neu gestartet, die Unterhaltung bleibt`, payload: { kind: "acp.renewed" } });
    return wake(sessionId, ctx);
  }

  return { connect, initialize, reloadOffer, renew, resumeNative, spawnAgent, wake };
}
