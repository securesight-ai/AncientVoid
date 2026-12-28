import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basicFeatures, type Ack, type Adapter, type AdapterCapabilities, type AdapterContext, type HealthReport, type ModelOption, type SessionHandle, type SessionSpec, type SteerInput } from "@ancientvoid/contracts";
import { spawnArgv } from "@ancientvoid/contracts";
import { probeModelCatalog } from "./catalog.ts";
import { ACP_PRESETS, ACP_PRESET_COMMANDS, AcpConfig, MAKI_BRIDGE_COMMANDS, run } from "./config.ts";
import type { AcpCore, AgentSession } from "./config.ts";
import { createTurns } from "./turns.ts";
import { createSessions } from "./sessions.ts";
export { ACP_PRESETS, pickModel, type SessionModels } from "./config.ts";

export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const cfg = AcpConfig.parse(config ?? {});
  const preset = cfg.preset ? ACP_PRESETS[cfg.preset] : undefined;
  const command = cfg.command ?? (preset ? [...preset.command] : undefined);
  if (!command) throw new Error("acp adapter: config needs `preset` or `command`");
  const env: Record<string, string> = { ...(preset?.env ?? {}), ...cfg.env };
  for (const [name, file] of Object.entries(cfg.envFiles)) env[name] = readFileSync(file.replace(/^~(?=\/)/, homedir()), "utf8").trim();
  const label = cfg.label ?? cfg.preset ?? "acp";
  /** ADR-0018/0061: a preset without a model option (copilot) offers neither a start choice nor a switch. */
  const modelChoice = (): "start" | "none" => (preset && "models" in preset && !preset.models ? "none" : "start");
  const sessions = new Map<string, AgentSession>();
  /** BUG-0060: sessions restored after a hub restart with no surviving agent. The agent (and its
   * history load) starts with the next prompt, not at recovery — 17 ACP sessions took 65 s. */
  const dormant = new Map<string, { native: string }>();
  const waking = new Map<string, Promise<AgentSession>>();
  const core: AcpCore = { cfg, preset, command, env, label, sessions, dormant };
  const turns = createTurns(core);
  const { armStuckWatch, newSession, selectModel, runBridgeCommand, runTurn, steerTurn } = turns;
  const { connect, initialize, resumeNative, spawnAgent, wake } = createSessions(core, turns);

  const adapter: Adapter = {
    id: "acp",
    version: "0.1.0",

    capabilities(): AdapterCapabilities {
      return {
        promptDelivery: "next-turn",
        ...(cfg.steerMethod ? { midTurnInput: true } : {}),
        reasoning: true,
        tools: true,
        cost: Object.keys(cfg.pricing).length > 0,
        steer: true,
        usage: false,
        ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
        ...(cfg.preset === "maki"
          ? cfg.bridgeCommands
            ? { commands: MAKI_BRIDGE_COMMANDS }
            : {}
          : cfg.preset && ACP_PRESET_COMMANDS[cfg.preset]
            ? { commands: ACP_PRESET_COMMANDS[cfg.preset] }
            : {}),
        nativeDiscovery: "none",
        nativeResume: "none",
        // BUG-0101/ADR-0044: maki and omp continue a recorded session through
        // this adapter's protocol — start({args:{resumeSessionId}}) without a
        // prompt loads the old conversation (session/load, ADR-0041 live
        // 2026-10-28: history imported, answered from the adopted context).
        // EPIC-P35 (07.11.2026): opencode meldet loadSession im Handshake und
        // lädt promptlos (live: Resume lud die Konversation, Kontext da). Der
        // Agent endet danach von selbst — seitdem macht dormant-on-exit die
        // Session weckbar: der nächste Prompt startet ihn und lädt erneut
        // (live zweimal belegt, Codewort aus dem Vorzug erinnert).
        // hub:true frees the PWA's „Weitermachen"; argv stays display-only
        // (ADR-0036) with the CLI's real --session flag. Presets without that
        // evidence (dsh, copilot, custom) stay undeclared — the honest state,
        // continuable via prompt.
        ...(cfg.preset === "maki" || cfg.preset === "omp" || cfg.preset === "opencode"
          ? { resume: { argv: [command?.[0] ?? cfg.preset, cfg.preset === "opencode" ? "--session" : "--resume", "{sessionId}"], ref: "native" as const, hub: true as const, auto: true as const } }
          : {}),
        // ADR-0018: tools are asked per call through request_permission —
        // as far as the agent asks (see the presets and docs/harness-matrix.md).
        // T7.10: images as content blocks when the agent says it takes them,
        // otherwise (and for other files) their text.
        features: basicFeatures({ toolGate: cfg.permissions === "hub" ? "native" : "allowlist", images: !(preset && "images" in preset && !preset.images), files: true, modelChoice: modelChoice(), modelSwitch: modelChoice() === "start", ...(cfg.planTool ? {} : { planReport: true }) }),
      };
    },

    /** ADR-0018: the model catalog for the start form — one provider/model
     * per line from a listing command. Derived for `… acp` agents (opencode:
     * `opencode models`), explicit via `modelsCommand`. Same line shape as
     * adapter-opencode's parseModelList (kept local, 8 lines). */
    async models(): Promise<ModelOption[]> {
      // dsh ≥ 0.2 has no listing command; its ACP session offers every provider and model.
      // maki 0.6.5: `maki models` exits 0 with empty output; `maki acp` lists them (live 2026-10-28).
      if (!cfg.modelsCommand && (cfg.preset === "dsh" || cfg.preset === "maki" || cfg.preset === "omp") && command) return probeModelCatalog(command, env);
      const cmd = cfg.modelsCommand ?? (command?.at(-1) === "acp" ? [...command.slice(0, -1), "models"] : undefined);
      if (!cmd) return [];
      const start = spawnArgv(cmd[0]!, cmd.slice(1));
      const { stdout } = await run(start.file, start.args, { timeout: 20_000, maxBuffer: 1024 * 1024, ...(start.shell ? { shell: true } : {}), ...(Object.keys(env).length > 0 ? { env: { ...process.env, ...env } } : {}) });
      return stdout
        .split("\n")
        .filter((line) => /^[\w.-]+\/\S+$/.test(line))
        .map((id) => ({ id }));
    },

    async start(spec: SessionSpec, ctx: AdapterContext): Promise<SessionHandle> {
      const proc = await spawnAgent(ctx, spec.env);
      const state = connect(ctx.sessionId, proc, ctx);
      const caps = await initialize(state);
      // continueStopped hands the native id as args.resumeSessionId — the
      // continued turn runs in the loaded conversation, not a fresh one.
      // BUG-0039: adoption sends importHistory along — the replay is then
      // the session's only history and goes to the stream.
      const startArgs = (spec.args ?? {}) as { resumeSessionId?: unknown; importHistory?: unknown };
      const resume = startArgs.resumeSessionId;
      try {
        const outcome = typeof resume === "string" && resume
          ? await resumeNative(state, ctx, resume, caps.loadSession, startArgs.importHistory === true, spec.model ?? cfg.model)
          : "unsupported";
        if (outcome === "loaded") {
          // loaded — the prompt (if any) continues the old conversation
        } else {
          // BUG-0126: "lost" (the agent no longer knows the id) said its
          // own event inside resumeNative; only "unsupported" needs the
          // generic note. Either way a fresh session carries the prompt.
          if (outcome === "unsupported" && typeof resume === "string" && resume) {
            ctx.emit({ type: "system", summary: `${label}: Agent kann Sessions nicht laden — neuer Kontext`, payload: { kind: "acp.context_lost" } });
          }
          await newSession(state, ctx, spec.model ?? cfg.model);
        }
      } catch (err) {
        await state.proc.kill("SIGTERM");
        if (sessions.get(ctx.sessionId) === state) sessions.delete(ctx.sessionId);
        throw err;
      }
      if (spec.prompt || spec.attachments?.length) runTurn(state, ctx, spec.prompt ?? "", spec.attachments);
      return { sessionId: ctx.sessionId, ...(proc.pid !== undefined ? { pid: proc.pid } : {}) };
    },

    async steer(handle: SessionHandle, input: SteerInput, ctx: AdapterContext): Promise<Ack> {
      const state = sessions.get(handle.sessionId);
      switch (input.kind) {
        case "prompt": {
          if (!state && dormant.has(handle.sessionId)) {
            // BUG-0060: the agent of a restored session starts now, with the first prompt.
            let waker = waking.get(handle.sessionId);
            if (!waker) {
              waker = wake(handle.sessionId, ctx).finally(() => waking.delete(handle.sessionId));
              waking.set(handle.sessionId, waker);
            }
            try {
              const woken = await waker;
              if (woken.busy) {
                woken.queued.push({ text: input.text, ...(input.attachments?.length ? { attachments: input.attachments } : {}) });
                return { ok: true, detail: "in der Warteschlange — wird nach dem Zug gesendet" };
              }
              if (runBridgeCommand(woken, ctx, input.text)) return { ok: true, detail: "Command ausgeführt — kein Modellturn" };
              runTurn(woken, ctx, input.text, input.attachments);
              return { ok: true };
            } catch (err) {
              return { ok: false, detail: `${label}: Agent konnte nicht gestartet werden — ${err instanceof Error ? err.message : String(err)}` };
            }
          }
          if (!state || !state.healthy) return { ok: false, detail: `${label}: Agent läuft nicht mehr — Session neu starten` };
          if (state.busy && cfg.steerMethod) {
            const steered = await steerTurn(state, ctx, input.text, input.attachments);
            if (steered) return steered;
          }
          if (state.busy) {
            // EPIC-P7 follow-up: a prompt while a turn runs is parked in the
            // FIFO queue and delivered when the turn ends — the phone never
            // has to wait for the agent to finish before typing.
            state.queued.push({ text: input.text, ...(input.attachments?.length ? { attachments: input.attachments } : {}) });
            ctx.emit({ type: "system", summary: `${label}: Nachricht wartet bis der Zug endet (${state.queued.length} in der Warteschlange)`, payload: { kind: "acp.queued", queued: state.queued.length } });
            return { ok: true, detail: "in der Warteschlange — wird nach dem Zug gesendet" };
          }
          if (runBridgeCommand(state, ctx, input.text)) return { ok: true, detail: "Command ausgeführt — kein Modellturn" };
          runTurn(state, ctx, input.text, input.attachments);
          return { ok: true };
        }
        case "park":
          if (state?.acpSessionId) state.conn.notify("session/cancel", { sessionId: state.acpSessionId });
          if (state?.queued.length) {
            ctx.emit({ type: "system", summary: `${label}: ${state.queued.length} wartende Nachricht(en) verworfen — Session geparkt`, payload: { kind: "acp.queued_dropped", count: state.queued.length } });
            state.queued = [];
          }
          return { ok: true };
        case "stop":
          await adapter.stop(handle, ctx);
          return { ok: true };
        case "configure": {
          // ADR-0061: Modellwechsel über dieselbe Auswahl wie beim Start; Modi kennt ACP hier nicht.
          if (input.permissionMode !== undefined) return { ok: false, detail: `${label}: Modus lässt sich in dieser Session nicht wechseln` };
          if (input.model === undefined) return { ok: true };
          if (modelChoice() !== "start") return { ok: false, detail: `${label}: Modell lässt sich nicht wechseln` };
          // Schlafende Session: der Hub trägt das Modell ein, `wake()` wendet es beim nächsten Prompt an.
          if (!state) return dormant.has(handle.sessionId) ? { ok: true, detail: "wird beim nächsten Prompt angewandt" } : { ok: false, detail: `${label}: keine laufende Session` };
          if (!state.acpSessionId) return { ok: false, detail: `${label}: Session startet noch` };
          if (state.busy) return { ok: false, detail: `${label}: Modellwechsel erst nach dem laufenden Zug` };
          try {
            if (await selectModel(state, ctx, state.acpSessionId, state.offered ?? {}, input.model, false)) return { ok: true };
          } catch (err) {
            return { ok: false, detail: `${label}: Modellwechsel fehlgeschlagen — ${err instanceof Error ? err.message : String(err)}` };
          }
          return { ok: false, detail: `${label}: Modell „${input.model}" wird nicht angeboten — die Session bleibt bei ihrem eigenen` };
        }
        case "resume":
          return { ok: false, detail: `${label}: weiter geht es mit einem neuen Prompt` };
      }
    },

    async status(handle: SessionHandle): Promise<HealthReport> {
      const state = sessions.get(handle.sessionId);
      if (!state && dormant.has(handle.sessionId)) return { state: "healthy", detail: "Agent startet mit dem nächsten Prompt", lastSeen: new Date().toISOString() };
      if (!state) return { state: "down", detail: "no agent process" };
      return { state: state.healthy ? "healthy" : "down", lastSeen: new Date().toISOString() };
    },

    /**
     * ADR-0014 for a persistent agent: take over the process that survived
     * the restart. A turn that was waiting for a permission answer can't be
     * answered any more (the request was read by the previous hub) — it is
     * cancelled, visibly. Without a surviving process: a new agent, which
     * loads the session when the agent can.
     */
    async recover(sessionId: string, _lastSeq: number, ctx: AdapterContext): Promise<SessionHandle | null> {
      const native = ctx.nativeSessionId ?? null;
      const adopted = (await ctx.adoptWorker?.({ persistent: true })) ?? null;
      if (adopted) {
        const state = connect(sessionId, adopted, ctx);
        state.acpSessionId = native;
        state.busy = ctx.turnActive === true;
        if (state.busy) armStuckWatch(state, ctx);
        ctx.emit({ type: "system", summary: `${label}: laufenden Agenten nach Hub-Neustart übernommen`, payload: { kind: "acp.recovered", cancelled: false } });
        return { sessionId, ...(adopted.pid !== undefined ? { pid: adopted.pid } : {}) };
      }
      if (!native) return null;
      dormant.set(sessionId, { native });
      ctx.emit({ type: "system", summary: `${label}: Agent startet mit dem nächsten Prompt`, payload: { kind: "acp.dormant" } });
      return { sessionId };
    },

    async stop(handle: SessionHandle): Promise<void> {
      dormant.delete(handle.sessionId);
      const state = sessions.get(handle.sessionId);
      if (!state) return;
      state.stopping = true;
      if (state.acpSessionId) state.conn.notify("session/cancel", { sessionId: state.acpSessionId });
      await state.proc.kill("SIGTERM");
      await state.proc.kill("SIGKILL");
      sessions.delete(handle.sessionId);
    },
  };
  return adapter;
}
