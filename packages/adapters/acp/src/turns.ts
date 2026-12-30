import { contentFromAnswers, fieldsFromSchema } from "./elicitation.ts";
import { providerErrorEvent, type Ack, type AdapterContext, type PromptAttachment } from "@ancientvoid/contracts";
import { RpcError } from "@ancientvoid/adapter-jsonrpc";
import { resolveContextWindow } from "@ancientvoid/models";
import { priceFor, turnCostUsd } from "./pricing.ts";
import type { UpdateMapper} from "./normalize.ts";
import { resolveRawInput } from "./normalize.ts";
import { KIND_LABEL, LIVE_FLUSH_MS, MODEL_WAIT_MS, STEER_TIMEOUT_MS, pickEffort, pickModel, promptBlocks } from "./config.ts";
import type { AcpCore, AgentSession, SessionModels, ToolCallInfo } from "./config.ts";

export function createTurns(k: AcpCore) {
  const { cfg, label } = k;

  function emitAll(ctx: AdapterContext, events: ReturnType<UpdateMapper["flush"]>): void {
    for (const e of events) ctx.emit(e);
  }

  /** BUG-0032: re-arm the stuck watchdog — every agent message is activity. */
  function armStuckWatch(state: AgentSession, ctx: AdapterContext): void {
    if (state.stuckTimer) clearTimeout(state.stuckTimer);
    state.stuckTimer = null;
    if (cfg.stuckTurnMs <= 0) return;
    state.stuckTimer = setTimeout(() => unstickTurn(state, ctx), cfg.stuckTurnMs);
  }

  /** BUG-0293: re-arm the trailing flush — LIVE_FLUSH_MS nach dem letzten
   * Update wird der Mapper-Puffer auch ohne ausstehenden Prompt geleert.
   * liveFlush deckt nur Hub-Prompt-Züge ab; der Trailing-Debounce liefert
   * Zug-Abschlussnachrichten harness-getriebener Züge (kein Tool-Call, keine
   * Prompt-Resolution danach) noch rechtzeitig in den Strom. */
  function armTrailingFlush(state: AgentSession, ctx: AdapterContext): void {
    if (state.trailingFlush) clearTimeout(state.trailingFlush);
    state.trailingFlush = setTimeout(() => {
      state.trailingFlush = null;
      // Replay-Inhalt hat der Load-Abschluss bereits geflusht (BUG-0036).
      if (state.replay) return;
      // BUG-0492/0496: im laufenden Hub-Zug ist Stille kein Ende des Gedankens oder der Nachricht.
      emitAll(ctx, state.busy ? state.mapper.flushInterim() : state.mapper.flush());
    }, LIVE_FLUSH_MS);
  }

  /** BUG-0032: a busy turn gone silent is cancelled loudly; an agent that
   * ignores the cancel is force-ended so the session recovers (was: busy
   * forever, every further prompt refused — 26 h live, 2026-09-25). */
  function unstickTurn(state: AgentSession, ctx: AdapterContext): void {
    state.stuckTimer = null;
    if (!state.busy || !state.healthy) return;
    if (state.pendingPermissions > 0 || state.activeTools.size > 0) return armStuckWatch(state, ctx);
    const minutes = Math.max(1, Math.round(cfg.stuckTurnMs / 60_000));
    const detail = `${label}: der Zug ist seit ${minutes} min stumm — Verbindung wird wiederhergestellt`;
    if (ctx.interrupt) {
      ctx.interrupt("adapter_down", detail);
      return;
    }
    ctx.emit(providerErrorEvent(label, detail));
    if (state.acpSessionId) state.conn.notify("session/cancel", { sessionId: state.acpSessionId });
    const seq = state.turnSeq;
    setTimeout(() => {
      if (!state.busy || state.turnSeq !== seq) return; // the cancel was honored — normal turn end took over
      state.turnSeq++; // the dangling prompt's late answer is not ours any more
      emitAll(ctx, state.mapper.flush());
      ctx.emit({ type: "system", summary: `${label}: Agent reagierte nicht auf session/cancel — Zug erzwungen beendet`, payload: { kind: "acp.turn_stuck" } });
      state.busy = false;
      ctx.turn?.("idle");
      drainQueue(state, ctx);
    }, Math.min(10_000, cfg.stuckTurnMs));
  }

  /** ACP permission request → the phone → the option the agent offered. */
  async function decidePermission(state: AgentSession, ctx: AdapterContext, params: unknown): Promise<unknown> {
    const p = params as { toolCall?: ToolCallInfo; options?: { optionId: string; kind: string }[] };
    const options = p.options ?? [];
    const pick = (kinds: string[]) => kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean);
    const deny = () => {
      const reject = pick(["reject_once", "reject_always"]);
      return reject ? { outcome: { outcome: "selected", optionId: reject.optionId } } : { outcome: { outcome: "cancelled" } };
    };
    if (cfg.permissions !== "hub" || !ctx.requestToolPermission) return deny();
    const seen = p.toolCall?.toolCallId ? state.calls.get(p.toolCall.toolCallId) : undefined;
    const call: ToolCallInfo = { ...seen, ...Object.fromEntries(Object.entries(p.toolCall ?? {}).filter(([, v]) => v !== undefined && v !== null)) };
    // BUG-0247/0248: rawInput may be incomplete at ask-time; never invent from title (PRD §8.5).
    const input = resolveRawInput(call.rawInput) ?? {};
    const answer = await ctx.requestToolPermission({
      toolName: (call.name ?? (call.kind ? KIND_LABEL[call.kind] : undefined) ?? call.title ?? call.kind ?? "tool").slice(0, 200),
      input,
      ...(call.toolCallId ? { toolUseId: call.toolCallId.slice(0, 200) } : {}),
    });
    if (answer.behavior !== "allow") return deny();
    // Never "always": every call is its own decision (ADR-0018).
    const allow = pick(["allow_once"]) ?? pick(["allow_always"]);
    return allow ? { outcome: { outcome: "selected", optionId: allow.optionId } } : deny();
  }

  function announce(ctx: AdapterContext, acpSessionId: string): void {
    ctx.emit({ type: "system", summary: `${label} · Session ${acpSessionId}`, payload: { kind: "acp.native_session", nativeSessionId: acpSessionId } });
  }

  async function newSession(state: AgentSession, ctx: AdapterContext, model?: string): Promise<void> {
    const res = (await state.conn.request("session/new", { cwd: ctx.workdir, mcpServers: [] }, cfg.startupTimeoutMs)) as { sessionId: string } & SessionModels;
    state.acpSessionId = res.sessionId;
    announce(ctx, res.sessionId);
    state.offered = res;
    if (model) await selectModel(state, ctx, res.sessionId, res, model, true);
  }

  /** Put the agent on `model` (ADR-0018 modelChoice "start"). `strict`: a model that is not offered fails the start. */
  async function selectModel(state: AgentSession, ctx: AdapterContext, sessionId: string, offered: SessionModels, model: string, strict: boolean): Promise<boolean> {
    state.offered = offered;
    // dsh registers routes from its settings right after boot: the answer
    // may predate them, a config_option_update follows (seen live).
    const find = () => (state.configOptions ? pickModel({ configOptions: state.configOptions }, model) : null) ?? pickModel(offered, model);
    let set = find();
    for (const until = Date.now() + MODEL_WAIT_MS; !set && Date.now() < until; set = find()) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 250);
        state.onConfig = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      state.onConfig = null;
    }
    if (!set) {
      if (strict) throw new Error(`${label}: Modell „${model}" wird nicht angeboten`);
      ctx.emit({ type: "system", summary: `${label}: Modell „${model}" wird nicht angeboten — die Session bleibt bei ihrem eigenen`, payload: { kind: "acp.model_unavailable", model } });
      return false;
    }
    await state.conn.request(set.method, { sessionId, ...set.params }, cfg.startupTimeoutMs);
    // ADR-0032: the window of THIS model — config table first, then the
    // curated one; rides the event so the PWA needs no adapter roundtrip.
    const window = resolveContextWindow(model, set.value, cfg.contextWindows);
    state.model = set.value;
    ctx.emit({
      type: "system",
      summary: `${label} · ${model}`,
      payload: { kind: "acp.model", model, value: set.value, ...(window !== null ? { contextWindowTokens: window } : {}) },
    });
    return true;
  }

  /** ADR-0158: die Denkstufe setzen. Was der Agent nicht anbietet, steht sichtbar im Verlauf; die Session läuft mit ihrer Stufe weiter. */
  async function selectEffort(state: AgentSession, ctx: AdapterContext, effort: string): Promise<boolean> {
    const set = (state.configOptions ? pickEffort({ configOptions: state.configOptions }, effort) : null) ?? pickEffort(state.offered ?? {}, effort);
    if (!set) {
      ctx.emit({ type: "system", summary: `${label}: Denkstufe „${effort}“ wird nicht angeboten — die Session behält ihre`, payload: { kind: "acp.effort_unavailable", effort } });
      return false;
    }
    const res = (await state.conn.request("session/set_config_option", { sessionId: state.acpSessionId, ...set }, cfg.startupTimeoutMs)) as SessionModels | null;
    if (res?.configOptions) state.configOptions = res.configOptions;
    return true;
  }

  /** BUG-0079: deklarierte Commands führt der Adapter selbst aus — kein
   * Modellturn, sichtbares acp.command_executed. Rückgabe true = behandelt.
   * Undeklarierte Slashes durchreichen (sichtbar als Chat, nichts still). */
  function runBridgeCommand(state: AgentSession, ctx: AdapterContext, text: string): boolean {
    if (!cfg.bridgeCommands || !text.trimStart().startsWith("/")) return false;
    const cmd = text.trimStart().split(/\s/, 1)[0] ?? text.trim();
    if (cmd !== "/new") return false;
    // BUG-0080: newSession() statt Roh-Request — nur dort wählt selectModel()
    // das konfigurierte Modell; die Frischsession lief sonst auf makis
    // Default (live: glm-5-code → ZHIPU 403 → „Internal error").
    void newSession(state, ctx, cfg.model)
      .then(() => {
        const sid = state.acpSessionId;
        if (sid) ctx.emit({ type: "system", summary: `${label}: Command /new ausgeführt — frischer Kontext (Session ${sid.slice(0, 8)}…)`, payload: { kind: "acp.command_executed", command: "/new", stopReason: "ok" } });
      })
      .catch((err: unknown) => {
        ctx.emit(providerErrorEvent(label, `/new gescheitert: ${err instanceof Error ? err.message : String(err)}`));
      });
    return true;
  }

  function drainQueue(state: AgentSession, ctx: AdapterContext): void {
    if (state.busy || !state.healthy) return;
    const next = state.queued.shift();
    if (!next) return;
    if (runBridgeCommand(state, ctx, next.text)) {
      drainQueue(state, ctx);
      return;
    }
    ctx.emit({ type: "system", summary: `${label}: wartende Nachricht wird jetzt zugestellt`, payload: { kind: "acp.queued_delivered", remaining: state.queued.length } });
    runTurn(state, ctx, next.text, next.attachments);
  }

  function runTurn(state: AgentSession, ctx: AdapterContext, text: string, attachments?: readonly PromptAttachment[]): void {
    state.busy = true;
    const seq = ++state.turnSeq; // BUG-0032: a forced end invalidates this turn's late answers
    ctx.turn?.("working");
    armStuckWatch(state, ctx);
    // BUG-0033: interim flush of buffered message/thought text — a no-op
    // tick when nothing is pending, the tail's live feed otherwise.
    const liveFlush = setInterval(() => {
      if (state.turnSeq === seq && state.busy) emitAll(ctx, state.mapper.flushInterim());
    }, LIVE_FLUSH_MS);
    void promptBlocks(text, attachments, state.images)
      .then((prompt) => state.conn.request("session/prompt", { sessionId: state.acpSessionId, prompt }))
      .then((res) => {
        if (state.turnSeq !== seq) return;
        const r = res as { stopReason?: string; usage?: { totalTokens?: number; inputTokens?: number; outputTokens?: number; thoughtTokens?: number; cachedReadTokens?: number; cachedWriteTokens?: number } | null };
        emitAll(ctx, state.mapper.flush());
        // Prompt usage can aggregate multiple model requests. Context comes from usage_update.
        const inTok = typeof r.usage?.inputTokens === "number" ? r.usage.inputTokens : undefined;
        const outTok = typeof r.usage?.outputTokens === "number" ? r.usage.outputTokens : undefined;
        const total = typeof r.usage?.totalTokens === "number" ? r.usage.totalTokens : inTok !== undefined && outTok !== undefined ? inTok + outTok : undefined;
        // EPIC-P84 (live: opencode 2.4, omp 19.2): inputTokens ist nur die frische Eingabe, Cache steht
        // daneben. Denk-Token zählen zur Ausgabe, wenn die Gesamtsumme sie belegt separat führt.
        const cached = (r.usage?.cachedReadTokens ?? 0) + (r.usage?.cachedWriteTokens ?? 0);
        const thought = r.usage?.thoughtTokens ?? 0;
        const separateThought = inTok !== undefined && outTok !== undefined && total !== undefined && total >= inTok + outTok + thought + cached;
        const output = outTok !== undefined && separateThought ? outTok + thought : outTok;
        const cost = turnCostUsd(priceFor(cfg.pricing, state.model ?? cfg.model), { ...(inTok !== undefined ? { input: inTok } : {}), ...(output !== undefined ? { output } : {}), ...(cached > 0 ? { cacheRead: cached } : {}) }, new Date());
        ctx.emit({
          type: "system",
          summary: `${label}: Zug beendet (${r.stopReason ?? "?"})`,
          payload: {
            kind: "acp.turn_end",
            stopReason: r.stopReason ?? null,
            ...(inTok !== undefined || output !== undefined ? { usage: { ...(inTok !== undefined ? { input: inTok } : {}), ...(output !== undefined ? { output } : {}) } } : {}),
            ...(cached > 0 ? { cacheInputTokens: cached } : {}),
          },
          ...(total !== undefined ? { tokensEst: total } : {}),
          ...(cost !== null ? { costUsd: cost, costSource: "estimated" as const } : {}),
        });
        if (r.stopReason === "refusal") {
          // maki-Brücke: ein mit "/" beginnender Prompt wird dort per run_command
          // ausgeführt und der Zug verworfen — refusal ist dann Erfolg, kein
          // Fehler (Stub-Beweis 2026-10-29). Nur mit bridgeCommands-Flag ehrlich.
          if (cfg.bridgeCommands && text.trimStart().startsWith("/")) {
            const cmd = text.trimStart().split(/\s/, 1)[0] ?? text.trim();
            ctx.emit({
              type: "system",
              summary: `${label}: Command ${cmd} über die Brücke beendet (refusal = kein Modellturn)`,
              payload: { kind: "acp.command_executed", command: cmd, stopReason: "refusal" },
            });
          } else {
            ctx.emit(providerErrorEvent(label, "Der Agent hat die Anfrage abgelehnt (refusal)."));
          }
        }
      })
      .catch((err: unknown) => {
        if (state.turnSeq !== seq) return;
        emitAll(ctx, state.mapper.flush());
        const detail = err instanceof Error ? err.message : String(err);
        if (!state.healthy && !state.stopping && ctx.interrupt) ctx.interrupt("worker_exit", detail);
        else ctx.emit(providerErrorEvent(label, detail));
      })
      .finally(() => {
        clearInterval(liveFlush);
        if (state.stuckTimer) {
          clearTimeout(state.stuckTimer);
          state.stuckTimer = null;
        }
        if (state.turnSeq !== seq) return;
        state.busy = false;
        if (state.healthy) ctx.turn?.("idle");
        drainQueue(state, ctx);
        });
        }

  /** ADR-0085: reicht eine Nachricht über `cfg.steerMethod` in den laufenden Zug. Null: der Agent hat sie abgelehnt
   * (meist ist der Zug gerade zu Ende) — sie geht den normalen Weg. Ohne Antwort bleibt offen, ob sie ankam: dann
   * weder vormerken noch neu senden, sonst käme sie doppelt an. */
  async function steerTurn(state: AgentSession, ctx: AdapterContext, text: string, attachments?: readonly PromptAttachment[]): Promise<Ack | null> {
    try {
      const prompt = await promptBlocks(text, attachments, state.images);
      await state.conn.request(cfg.steerMethod!, { sessionId: state.acpSessionId, prompt }, STEER_TIMEOUT_MS);
      armStuckWatch(state, ctx);
      return { ok: true, detail: "in den laufenden Zug gereicht" };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      if (!(err instanceof RpcError)) return { ok: false, detail: `${label}: unklar, ob die Nachricht im laufenden Zug ankam — ${detail}` };
      ctx.emit({ type: "system", summary: `${label}: Lenken abgelehnt — die Nachricht geht als nächster Zug`, payload: { kind: "acp.steer_refused", detail: detail.slice(0, 300) } });
      return null;
    }
  }

  /** T21.4: an agent's form (`elicitation/create`) becomes the phone's question form. URL mode is not offered. */
  async function answerElicitation(ctx: AdapterContext, params: { mode?: unknown; message?: unknown; requestedSchema?: unknown; toolCallId?: unknown }): Promise<unknown> {
    if (params.mode !== undefined && params.mode !== "form") throw new RpcError(-32602, "elicitation: nur der Formular-Modus wird angeboten");
    if (!ctx.requestToolPermission) return { action: "decline" };
    const fields = fieldsFromSchema(typeof params.message === "string" ? params.message : "", (params.requestedSchema ?? {}) as Parameters<typeof fieldsFromSchema>[1]);
    if (fields.length === 0) return { action: "decline" };
    const answer = await ctx.requestToolPermission({
      toolName: "AskUserQuestion",
      input: { questions: fields.map((f) => f.question) },
      ...(typeof params.toolCallId === "string" ? { toolUseId: params.toolCallId } : {}),
    });
    if (answer.behavior !== "allow") return { action: "decline" };
    return { action: "accept", content: contentFromAnswers(fields, (answer.updatedInput.answers ?? {}) as Record<string, string>) };
  }

  return { emitAll, steerTurn, armStuckWatch, armTrailingFlush, unstickTurn, decidePermission, announce, newSession, selectEffort, selectModel, runBridgeCommand, drainQueue, runTurn, answerElicitation };
}

export type AcpTurns = ReturnType<typeof createTurns>;
