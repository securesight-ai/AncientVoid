import type { Adapter, AdapterCapabilities, AdapterContext, Ack, HealthReport, ModelOption, SessionHandle, SessionSpec, SteerInput, WorkerProcess } from "@ancientvoid/contracts";
import { modelsFromCommand } from "@ancientvoid/models";
import { ClaudeConfig, ClaudeSessionArgs, PERMISSION_MODES, bypassesPermissions } from "./config.ts";
import type { ClaudeCore, LiveClaude, SessionMeta } from "./config.ts";
import { createRuntime } from "./runtime.ts";
import { importTranscript } from "./transcript.ts";
import { claudeCatalog, effortArgs } from "./catalog.ts";
import { buildIsolatedArgs, isolatedSpawnRefusal } from "./isolated.ts";
import { EINMALZUG_LAEUFT, assertOneTurn, goneWithin, oneTurnRequest, settleSpawn } from "./one-turn.ts";

/** ADR-0155 §3: die isolierte Zweitmeinung ist ein Auftrag — nach ihm nimmt die Session nichts mehr an. */
const ISOLATED_ONE_ORDER = "claude: die isolierte Zweitmeinung ist ein Auftrag — kein Folgeprompt, kein Resume und keine Einstellung (ADR-0155 §3).";
export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const cfg: ClaudeConfig = ClaudeConfig.parse(config ?? {});
  const procs = new Map<string, LiveClaude>();
  const sessions = new Map<string, SessionMeta>();
  /** Prozesse, deren Zugende (`result`) der Hub schon als idle kennt. Kommt danach ohne neuen Prompt weiter Inhalt
   * (Hintergrundjob-Meldung, Claude setzt selbst fort), muss der Hub wieder `working` sehen — sonst endet der
   * nächste echte Zug ohne `turn_end` und die UI hängt auf „arbeitet“ (Pause war der einzige Ausweg). */
  const idleReported = new WeakSet<WorkerProcess>();
  const k: ClaudeCore = { cfg, procs, sessions, idleReported };
  const { askHub, workerEnv, permissionArgs, buildArgs, sendPrompt, startTurn, withSkill, withAttachments, attach } = createRuntime(k);

  const adapter: Adapter = {
    id: "claude",
    version: "0.1.0",

    capabilities(): AdapterCapabilities {
      // usage: true (ADR-0004) — claude's stream carries a real
      // rate_limit_event with unifiedWindows utilization/resetsAt,
      // verified against real captures (normalize.ts).
      return {
        promptDelivery: "next-turn",
        // ADR-0098 (BUG-0235): der Streaming-Input-Prozess nimmt Meldungen
        // mitten im laufenden Zug an (stdin, injiziert nach dem laufenden
        // Tool-Call) — kein Zweitprozess nötig, ADR-0074 bleibt heil.
        midTurnInput: true,
        // ADR-0098: promptloser Start spawnt nichts — die Session öffnet idle,
        // statt ewig "working" zu hängen (e2e-Fund 2026-11-20).
        promptlessStartIdle: true,
        reasoning: true,
        tools: true,
        cost: true,
        steer: true,
        usage: true,
        ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
        nativeDiscovery: "none",
        nativeResume: "native",
        // ADR-0036: `claude --help`: "--resume <session-id>, continues that
        // session" — same flag this adapter itself spawns (start --resume),
        // and the one PcOpenNotice showed live (ADR-0034).
        // EPIC-P35 T35.3: `hub: true` — die promptlose Übernahme (start ohne
        // Prompt bleibt idle, ADR-0040) macht „Weitermachen“ hub-fähig.
        resume: { argv: ["claude", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
        // ADR-0042 (EPIC-P25): documented — headless `-p` evaluates slash
        // prompts, picker-based commands excluded (code.claude.com/docs/en/
        // headless + /en/commands: /clear, /compact are argument-based, not
        // pickers). Live verification per CLI is T25.6; until then this is
        // the documented level, honestly marked in docs/adapters.md.
        commands: [
          { name: "/clear", description: "Gesprächsverlauf leeren — neuer Kontext in derselben Session", scope: "both" },
          { name: "/compact", description: "Kontext komprimieren, optional mit Anleitung als Text", scope: "both" },
        ],
        // ADR-0140: ein Zug ohne Menschen für Loops — live belegt 01.12.2026 (Claude Code 2.1.333):
        // ohne --dangerously-skip-permissions fragt `-p` niemanden und committet nicht. Ohne die
        // extraArgs der Registrierung (deren --model ist der Katalog-Default; doppelte Flags blieben).
        headless: { argv: [cfg.command, "-p", "--dangerously-skip-permissions", "{prompt}"], model: ["--model", "{model}"] },
        // ADR-0018. Hub prompts: every tool that needs a decision is asked
        // on the phone (native). Off: `claude -p` denies every tool that
        // would ask — a fixed list (settings/--allowedTools), nobody asked.
        nativeSkills: true,
        features: {
          followUp: true,
          interrupt: true,
          toolGate: bypassesPermissions(cfg.extraArgs) ? "bypass" : askHub ? "native" : "allowlist",
          questions: askHub,
          modelChoice: "start", modelSwitch: true, effortChoice: true, permissionModes: PERMISSION_MODES,
          // ADR-0155 §2 (T117.5): live belegt an Claude Code 2.1.351 (17.12.2026) — `--resume <id> --model B`
          // läuft auf B; der nächste normale Start benennt die dauerhafte Wahl wieder ausdrücklich, weil die CLI
          // das Modell der letzten Zug behält. Ohne dauerhafte Wahl lehnt der Adapter den Einmalzug ab (one-turn.ts).
          turnModel: "restart",
          skills: true,
          agents: true,
          images: true,
          files: true,
          contextFork: false,
          // ADR-0155 §3 (T117.10): live belegt am 17.12.2026 (Claude Code 2.1.351) — Form in isolated.ts.
          isolatedReview: true,
        },
      };
    },

    /** ADR-0018: the aliases `claude --help` names (2.1.280) — each
     * resolves to the latest model of that line. ADR-0054: `modelsCommand`
     * aus der Konfiguration schlägt die Aliase. */
    async models(): Promise<ModelOption[]> {
      if (cfg.modelsCommand) return modelsFromCommand(cfg.modelsCommand);
      return claudeCatalog();
    },

    async start(spec: SessionSpec, ctx: AdapterContext): Promise<SessionHandle> {
      const args = ClaudeSessionArgs.safeParse(spec.args);
      const skill = args.success ? args.data?.skill : undefined;
      const agentPersona = args.success ? args.data?.agent : undefined;
      const resumeSessionId = args.success ? args.data?.resumeSessionId : undefined;
      const secondOpinion = args.success ? args.data?.secondOpinion : undefined;
      if (!secondOpinion && spec.args?.secondOpinion !== undefined) {
        throw new Error("claude: args.secondOpinion muss { requestId, sourceSessionId } sein — der Auftrag startet nicht.");
      }      if (resumeSessionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resumeSessionId)) {
        // Live-Fund 2026-09-28: adopting a subagent transcript sent
        // `agent-…` as the resume id — the CLI dies with exit 1 and an
        // opaque stdout error. Fail loudly before spawning anything.
        throw new Error(`Claude kann „${resumeSessionId}" nicht fortsetzen — keine Session-ID (UUID). Subagent-Verläufe gehören zu ihrer Haupt-Session.`);
      }
      const permissionMode = args.success ? (args.data?.permissionMode ?? cfg.permissionMode) : cfg.permissionMode;
      const effort = args.success ? args.data?.effort : undefined;
      const forkNext = Boolean(resumeSessionId && args.success && args.data?.forkSession);
      const meta: SessionMeta = { healthy: true, degraded: false, skill, permissionMode, model: spec.model, effort, forkNext, ...(resumeSessionId ? { resumeSessionId } : {}) };
      const att = withAttachments(spec.prompt ?? "", spec.attachments);
      if (secondOpinion) {
        // ADR-0155 §3 (T117.10): der isolierte Einmalzug in der gemessenen Form — kein Streaming-Prozess, keine
        // Freigabe-Brücke, kein --add-dir, keine extraArgs der Registrierung; der Prozess endet mit dem Zug.
        const verweigert = isolatedSpawnRefusal(cfg.command);
        if (verweigert) throw new Error(verweigert);
        const isolated: SessionMeta = { healthy: true, degraded: false, isolatedReview: { requestId: secondOpinion.requestId }, model: spec.model };
        const proc = await ctx.spawnWorker(buildIsolatedArgs(cfg.command, att.prompt, spec.model, Boolean(ctx.stream)), { stdin: "pipe" });
        attach(ctx.sessionId, proc, ctx, isolated);
        return { sessionId: ctx.sessionId, ...(proc.pid !== undefined ? { pid: proc.pid } : {}) };
      }
      const text = withSkill(att.prompt, skill);
      // ADR-0155 §2 (T117.5): der Einmalzug — geprüft, bevor irgendetwas gespawnt oder gemeldet wird.
      const oneTurn = oneTurnRequest(spec.args);
      if (oneTurn) assertOneTurn(oneTurn, spec, resumeSessionId, text);
      // ADR-0074: der Einmalzug ist ein neuer Prozess auf derselben nativen Session. Der Hub stoppt vorher
      // (ADR-0155 §2) — läuft dennoch noch einer, ist das ein Fehler und kein zweiter Prozess.
      if (oneTurn && procs.has(ctx.sessionId)) throw new Error("claude: Für diese Session läuft noch ein Prozess — kein zweiter Prozess auf derselben nativen Session (ADR-0074). Der Hub muss vor der Einmalwahl stoppen.");
      // Where the continued conversation happened: its transcript becomes
      // the hub's history, so the phone shows where the run stands without
      // asking the agent first. Awaited — history before the new turn.
      if (resumeSessionId) await importTranscript(ctx, spec.project, resumeSessionId, cfg.claudeDir);
      if (!spec.prompt?.trim() && !spec.attachments?.length) {
        // ADR-0040/ADR-0098: kein Prompt, kein Zug — und kein Prozess: ein
        // Streaming-Prozess ohne erste stdin-Nachricht würde nur auf Eingabe
        // warten und die Session auf `working` halten (e2e-Fund 2026-11-20).
        // Idle zwischen Zügen; der nächste steer spawnt (mit --resume und
        // Fork, falls übernommen; `claude -p "" --resume` starb zudem am
        // "No deferred tool marker", live 2026-10-27).
        sessions.set(ctx.sessionId, meta);
        return { sessionId: ctx.sessionId };
      }
      meta.forkNext = false;
      const dirs = att.dirs.flatMap((d) => ["--add-dir", d]);
      if (oneTurn) {
        // ADR-0155 §2 (T117.5): der Einmal-Prozess — `--resume <id> --model B`, Prompt im Argv, endet mit dem
        // Zug (kein stdin-Kanal, nicht persistent: der Hub meldet das Zugende über den Exit, kein Kill).
        // `meta.model` bleibt die dauerhafte Wahl: der nächste normale Prompt startet wieder mit ihr.
        const proc = await ctx.spawnWorker(
          buildArgs(resumeSessionId, undefined, oneTurn.turnModel, [...(await permissionArgs(ctx)), ...effortArgs(effort), ...dirs], permissionMode, true, false, Boolean(ctx.stream), text),
          workerEnv(spec.env),
        );
        attach(ctx.sessionId, proc, ctx, meta, true);
        ctx.emit({ type: "system", summary: `Claude · Einmalzug mit ${oneTurn.turnModel.slice(0, 80)}`, payload: { kind: "claude.turn_model", model: "turn", value: oneTurn.turnModel } });
        startTurn(proc, ctx);
        return { sessionId: ctx.sessionId, ...(proc.pid !== undefined ? { pid: proc.pid } : {}) };
      }
      // ADR-0098: ein persistenter Streaming-Prozess; der Prompt geht als
      // NDJSON-Zeile auf den stdin-Kanal, nicht ins Argv.
      const proc = await ctx.spawnWorker(
        buildArgs(resumeSessionId, agentPersona, spec.model, [...(await permissionArgs(ctx)), ...effortArgs(effort), ...dirs], permissionMode, true, forkNext, Boolean(ctx.stream)),
        { stdin: "pipe", persistent: true, ...workerEnv(spec.env) },
      );
      attach(ctx.sessionId, proc, ctx, meta);
      sendPrompt(proc, text, ctx);
      const handle: SessionHandle = {
        sessionId: ctx.sessionId,
        ...(proc.pid !== undefined ? { pid: proc.pid } : {}),
      };
      return handle;
    },

    async steer(handle: SessionHandle, input: SteerInput, ctx: AdapterContext): Promise<Ack> {
      const meta = sessions.get(handle.sessionId);
      // ADR-0155 §3: ein isolierter Auftrag nimmt nichts weiter an — Stoppen und Parken bleiben frei.
      if (meta?.isolatedReview && input.kind !== "stop" && input.kind !== "park") return { ok: false, detail: ISOLATED_ONE_ORDER };
      switch (input.kind) {
        case "prompt": {
          // ADR-0098: ein lebender Streaming-Prozess nimmt die Meldung auf
          // dem stdin-Kanal an — mitten im Zug (injiziert nach dem laufenden
          // Tool-Call) wie zwischen Zügen. Nie ein Zweitprozess auf dieselbe
          // native Session (ADR-0074); erst nach Exit spawnt der nächste
          // Prompt einen frischen --resume-Prozess. Der Skill (falls einer)
          // wird wie bisher auf jeden Prompt reappliziert; --agent bewusst
          // nicht (siehe buildArgs' Doc-Kommentar).
          const att = withAttachments(input.text, input.attachments);
          const pending = procs.get(handle.sessionId);
          // ADR-0155 §2 / ADR-0074: der Einmal-Prozess nimmt keine Eingabe an, und solange er lebt, gibt es
          // keinen zweiten Prozess auf dieselbe native Session. Hat er sein Zugende gemeldet, wartet der
          // Prompt nur noch auf seinen Exit.
          if (pending?.oneTurn && !(pending.turnEnded && (await goneWithin(pending.proc)))) return { ok: false, detail: EINMALZUG_LAEUFT };
          const live = procs.get(handle.sessionId);
          if (live?.oneTurn) return { ok: false, detail: EINMALZUG_LAEUFT };
          if (live) {
            if (live.proc.stdinMode === "tty") return { ok: false, detail: "Der übernommene Claude-Prozess hat erst nach seinem Zugende einen Streaming-Eingabekanal." };
            if (att.dirs.length > 0) {
              // --add-dir gilt je Prozess und ist im laufenden nicht
              // nachrüstbar — der Pfad steht im Prompt, ein nötiger Zugriff
              // geht über die Freigabe-Brücke (ADR-0018 §3). Fail loud.
              ctx.emit({
                type: "system",
                summary: "claude: Anhang-Verzeichnis im laufenden Zug nicht mehr freigebbar (--add-dir gilt je Prozess) — Zugriff läuft über die Freigabe-Brücke",
                payload: { kind: "claude.add_dir_live_skipped", count: att.dirs.length },
              });
            }
            sendPrompt(live.proc, withSkill(att.prompt, meta?.skill), ctx);
            return { ok: true };
          }
          // Nach dem Exit eines Prozesses ohne Eingabekanal: erst spawnen, wenn die Exit-Heuristik des Hubs abgelaufen ist.
          await settleSpawn(meta);
          const fork = meta?.forkNext === true;
          if (meta) meta.forkNext = false;
          const proc = await ctx.spawnWorker(
            buildArgs(meta?.resumeSessionId, undefined, meta?.model, [...(await permissionArgs(ctx)), ...effortArgs(meta?.effort), ...att.dirs.flatMap((d) => ["--add-dir", d])], meta?.permissionMode, true, fork, Boolean(ctx.stream)),
            { stdin: "pipe", persistent: true, ...workerEnv(undefined) },
          );
          attach(handle.sessionId, proc, ctx, meta ?? { healthy: true, degraded: false });
          sendPrompt(proc, withSkill(att.prompt, meta?.skill), ctx);
          return { ok: true };
        }
        case "stop":
          await adapter.stop(handle, ctx);
          return { ok: true };
        case "park": {
          await procs.get(handle.sessionId)?.proc.kill("SIGTERM");
          return { ok: true };
        }
        case "configure": {
          if (!meta) return { ok: false, detail: "claude: Session unbekannt" };
          if (input.permissionMode !== undefined && !(PERMISSION_MODES as readonly string[]).includes(input.permissionMode)) {
            return { ok: false, detail: `claude: Modus „${input.permissionMode}“ unbekannt` };
          }
          const live = procs.get(handle.sessionId);
          // Ein Einmal-Prozess hat keinen Steuerungskanal — die dauerhafte Wahl gilt ab dem nächsten normalen Start.
          if (live && live.proc.stdinMode !== "tty" && !live.oneTurn) {
            if (input.model !== undefined) {
              const ack = await live.control({ subtype: "set_model", model: input.model });
              if (!ack.ok) return ack;
            }
            if (input.permissionMode !== undefined) {
              const ack = await live.control({ subtype: "set_permission_mode", mode: input.permissionMode });
              if (!ack.ok) {
                if (input.model === undefined) return ack;
                const reverted = await live.control({ subtype: "set_model", model: meta.model ?? null });
                return reverted.ok ? ack : { ok: false, detail: "Claude hat den Moduswechsel und das Zurücksetzen des Modells nicht bestätigt." };
              }
            }
          }
          if (input.permissionMode !== undefined) meta.permissionMode = input.permissionMode;
          if (input.model !== undefined) meta.model = input.model;
          if (input.effort !== undefined) {
            // ADR-0158: `--effort` gilt je Prozess und ist im laufenden nicht änderbar — die Wahl gilt ab dem nächsten Prozess-Start.
            meta.effort = input.effort ?? undefined;
            if (live && !live.oneTurn) return { ok: true, detail: "Die Effort-Stufe gilt ab dem nächsten Prozess-Start der Session (nach Parken oder Stoppen)." };
          }
          return { ok: true };
        }
        case "resume":
          // claude has no bare "continue without a new prompt" mode in
          // print mode — resuming needs a prompt. Honest no rather than a
          // fake success (capabilities() must not promise more than this
          // holds).
          return { ok: false, detail: "claude: resume needs a prompt — steer with kind: 'prompt' instead" };
      }
    },

    async status(handle: SessionHandle): Promise<HealthReport> {
      const meta = sessions.get(handle.sessionId);
      if (!meta) return { state: "down", detail: "no live process" };
      if (meta.degraded) {
        return { state: "degraded", detail: "unhandled stream-json event seen", lastSeen: new Date().toISOString() };
      }
      return { state: meta.healthy ? "healthy" : "down", lastSeen: new Date().toISOString() };
    },

    /** ADR-0014: after a hub restart, take over the turn that is still
     * running, or continue natively with the next prompt. ADR-0061: the
     * session's model rides along (BUG-0414) — the next restart of the turn
     * process carries `--model` again instead of the CLI default. ADR-0033:
     * the session's permission mode rides along the same way (BUG-0484);
     * without it the next turn asked for every shell call. */
    async recover(sessionId: string, _lastSeq: number, ctx: AdapterContext): Promise<SessionHandle | null> {
      const native = ctx.nativeSessionId ?? undefined;
      const proc = (await ctx.adoptWorker?.({ persistent: true })) ?? null;
      if (!proc && !native) return null;
      const meta: SessionMeta = {
        healthy: true,
        degraded: false,
        model: ctx.model ?? undefined,
        effort: ctx.effort ?? undefined,
        permissionMode: ctx.permissionMode ?? cfg.permissionMode,
        ...(native ? { resumeSessionId: native } : {}),
      };
      if (proc) attach(sessionId, proc, ctx, meta);
      else sessions.set(sessionId, meta);
      return { sessionId, ...(proc?.pid !== undefined ? { pid: proc.pid } : {}) };
    },

    async stop(handle: SessionHandle): Promise<void> {
      await procs.get(handle.sessionId)?.proc.kill("SIGTERM");
      procs.delete(handle.sessionId);
      sessions.delete(handle.sessionId);
    },

  };

  return adapter;
}
