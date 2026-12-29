import { VERDICHTUNG_FRIST_MS } from "./fristen.ts";
import { z } from "zod";
import { providerErrorEvent, type AdapterContext, type WorkerProcess } from "@ancientvoid/contracts";
import { contextWindowFor, modelsFromCommand, parseModelTable, reconcileContextWindow, type ListedModel } from "@ancientvoid/models";
import { createPiStream } from "./normalize.ts";
import { createPiRpc } from "./rpc.ts";
import { createLivePump } from "@ancientvoid/contracts";
import { ASK_USER_PROMPT, PLAN_EXTENSION, type PiCore, type PiWorker, type SessionMeta } from "./config.ts";

export function createRuntime(k: PiCore) {
  const { cfg, env, procs, resumes, arbeiter, sessionStufen } = k;
  const askArgs = cfg.askUser ? ["--append-system-prompt", ASK_USER_PROMPT] : [];
  const planArgs = cfg.planTool ? ["-e", PLAN_EXTENSION] : [];


  /**
   * BUG-0297: pi verdichtet nach dem Fenster aus seinem eigenen Katalog, und `pi --list-models`
   * nennt es (`1M`, `204.8K`). Die kuratierte Tabelle in `@ancientvoid/models` hinkt jedem
   * Modell hinterher, das ein Anbieter neu herausbringt — für glm-5.4 behauptete sie 204.800,
   * pi lief mit 1 M, und die Anzeige stand auf „Kontext 195 %“. Einmal je Adapter gelesen
   * (erstes Mal ~0,4 s, dann aus dem Cache); schlägt es fehl, gilt die Tabelle, und das steht im Log.
   */
  let fensterKatalog: Promise<readonly ListedModel[]> | null = null;
  function fensterVonPi(model: string, log: AdapterContext["log"]): Promise<number | null> {
    fensterKatalog ??= modelsFromCommand([cfg.command, "--list-models"], { env, parse: parseModelTable, timeoutMs: 5_000 }).catch((err: unknown) => {
      log("warn", "pi: Modellverzeichnis nicht lesbar — Kontextfenster aus der Tabelle", {
        detail: String((err as { message?: unknown } | null)?.message ?? err).slice(0, 300),
      });
      return [];
    });
    const nadel = model.toLowerCase();
    return fensterKatalog.then((list) => list.find((m) => m.id.toLowerCase() === nadel || m.id.toLowerCase().endsWith(`/${nadel}`))?.contextWindowTokens ?? null);
  }

  /** Das Fenster der Modell-Ansage: Konfiguration vor pi (BUG-0297) vor der Tabelle. */
  async function modellFenster(model: string, log: AdapterContext["log"]): Promise<number | undefined> {
    const overrideHit = Object.entries(cfg.contextWindows).find(([needle]) => model.toLowerCase().includes(needle.toLowerCase()));
    if (overrideHit) return overrideHit[1];
    if (cfg.contextWindowTokens !== undefined) return cfg.contextWindowTokens;
    return reconcileContextWindow(await fensterVonPi(model, log), contextWindowFor(model)) ?? undefined;
  }

  function rpcArgs(sessionId: string, model: string | undefined, resume?: { file: string; fork: boolean }): string[] {
    const args = [cfg.command, "--mode", "rpc"];
    if (resume) args.push(resume.fork ? "--fork" : "--session", resume.file);
    if (model) args.push("--model", model);
    // ADR-0158: die gewählte Denkaufwand-Stufe überlebt den Neustart des Steuerprozesses.
    const stufe = sessionStufen.get(sessionId);
    if (stufe) args.push("--thinking", stufe);
    return [...args, ...askArgs, ...planArgs, ...cfg.extraArgs];
  }

  /** Ein Steuerprozess für eine Session: starten, Protokoll an den Hub hänken,
   * die native Session-Datei festhalten (für /compact, Übernahme, Fortsetzen). */
  async function startWorker(sessionId: string, ctx: AdapterContext, meta: SessionMeta, model: string | undefined): Promise<PiWorker> {
    const proc = await ctx.spawnWorker(rpcArgs(sessionId, model, resumes.get(sessionId)), { stdin: "pipe", persistent: true, env });
    return steuereProzess(sessionId, ctx, meta, proc);
  }

  const contextUsageSchema = z.object({
    contextUsage: z.object({
      tokens: z.number().int().nonnegative().nullable(),
      contextWindow: z.number().int().positive(),
    }),
  });

  async function reportNativeContext(worker: PiWorker, ctx: AdapterContext) {
    const response = await worker.rpc.request("get_session_stats", undefined, 2_000);
    if (!response.success) {
      ctx.log("warn", "pi: Kontextmessung nicht verfügbar", { detail: response.error?.slice(0, 300) });
      return null;
    }
    const result = contextUsageSchema.safeParse(response.data);
    if (!result.success) return null;
    const { tokens, contextWindow } = result.data.contextUsage;
    emitNativeContext(ctx, tokens, contextWindow);
    return result.data.contextUsage;
  }

  function emitNativeContext(ctx: AdapterContext, tokens: number | null, window: number): void {
    ctx.emit({
      type: "system",
      summary: "pi: Kontextfenster aktualisiert",
      payload: { kind: "pi.context", contextInputTokens: tokens, contextWindowTokens: window },
    });
  }

  async function finishWorkerTurn(worker: PiWorker, ctx: AdapterContext, aborted: boolean): Promise<void> {
    worker.settling = true;
    try {
      const context = await reportNativeContext(worker, ctx);
      const threshold = cfg.autoCompactAtPercent;
      // Die Schwelle hier ist maßgeblich, nicht pi's native Auto-Compaction:
      // Ist die aus, verdichtete sonst gar nichts (der 32k-429-Fall).
      if (aborted || worker.failed || threshold === false ||
          !context || context.tokens === null || context.tokens / context.contextWindow * 100 < threshold ||
          ctx.signal.aborted || arbeiter.get(ctx.sessionId) !== worker) return;
      const result = await worker.rpc.request("compact", undefined, VERDICHTUNG_FRIST_MS);
      worker.compactUncertain = result.timedOut === true;
      const detail = result.error?.slice(0, 300);
      if (result.success && !(await reportNativeContext(worker, ctx))) {
        emitNativeContext(ctx, null, context.contextWindow);
      }
      ctx.emit({
        type: "system",
        summary: result.success
          ? `pi: Kontext bei mindestens ${threshold} % verdichtet`
          : `pi: frühe Verdichtung fehlgeschlagen${detail ? ` — ${detail}` : ""}`,
        payload: { kind: "pi.early_compaction", success: result.success, threshold, ...(detail ? { detail } : {}) },
      });
    } finally {
      worker.settling = false;
      if (!ctx.signal.aborted && arbeiter.get(ctx.sessionId) === worker) ctx.turn?.("idle");
    }
  }

  /** Hängt einen Steuerprozess an die Session — egal ob frisch gestartet oder nach
   * einem Hub-Neustart überlebt. Nur hier wird das JSONL-Gespräch geführt. */
  async function steuereProzess(sessionId: string, ctx: AdapterContext, meta: SessionMeta, proc: WorkerProcess): Promise<PiWorker> {
    const live = ctx.stream ? createLivePump((f) => ctx.stream?.(f)) : undefined;
    const strom = createPiStream(live);
    const worker: PiWorker = {
      proc, running: false, settling: false, failed: false, nativeAutoCompaction: false, compactUncertain: false,
      rpc: undefined as unknown as ReturnType<typeof createPiRpc>,
    };
    const rpc = createPiRpc(proc, (record) => {
      // Zugrahmen: ein persistenter Prozess endet nicht pro Zug, also meldet der
      // Adapter sie selbst (contracts: ctx.turn für persistente Worker). pi sagt
      // `agent_start` und `agent_settled` — letzteres heißt: pi macht von allein
      // weiter mit nichts (docs/rpc.md), genau die Zuggrenze.
      if (record.type === "agent_start") {
        worker.running = true;
        worker.failed = false;
        ctx.turn?.("working");
      }
      for (const event of strom.push(`${JSON.stringify(record)}\n`)) {
        if (event.payload.kind === "provider.error") worker.failed = true;
        ctx.emit(event);
      }
      if (record.type === "agent_settled" && !worker.settling) {
        worker.running = false;
        void finishWorkerTurn(worker, ctx, record.aborted === true).catch((err: unknown) => {
          ctx.log("warn", "pi: Kontextprüfung nach dem Zug fehlgeschlagen", { detail: String(err).slice(0, 300) });
        });
      }
    });
    worker.rpc = rpc;
    let fehlerText = "";
    proc.onStderr((chunk: string) => {
      fehlerText = (fehlerText + chunk).slice(-2000);
      ctx.log("warn", "pi stderr", { chunk: chunk.slice(0, 500) });
    });
    proc.onExit((code: number | null) => {
      meta.busy = false;
      for (const event of strom.end()) ctx.emit(event);
      live?.close();
      if (code !== 0 && code !== null && fehlerText.trim()) ctx.emit(providerErrorEvent("pi", fehlerText.trim()));
      ctx.emit({ type: "system", summary: "pi: Steuerprozess beendet", payload: { kind: "pi.worker_end", code: code ?? 0 } });
      if (procs.get(sessionId) === proc) procs.delete(sessionId);
      if (arbeiter.get(sessionId) === worker) arbeiter.delete(sessionId);
    });
    arbeiter.set(sessionId, worker);
    procs.set(sessionId, proc);
    meta.healthy = true;
    settleFork(sessionId);
    const zustand = await rpc.request("get_state", undefined, 8_000);
    if (zustand.success && zustand.data && typeof zustand.data === "object") {
      const d = zustand.data as { sessionId?: unknown; sessionFile?: unknown; isStreaming?: unknown; autoCompactionEnabled?: unknown; model?: unknown };
      worker.running = d.isStreaming === true;
      worker.nativeAutoCompaction = d.autoCompactionEnabled === true;
      const model = z.object({
        id: z.string().min(1).max(400),
        provider: z.string().min(1).max(200),
        contextWindow: z.number().int().positive(),
        maxTokens: z.number().int().positive().optional(),
      }).safeParse(d.model);
      if (model.success) {
        const { provider, id, contextWindow, maxTokens } = model.data;
        ctx.emit({
          type: "system",
          summary: `pi: Modell ${provider}/${id}`,
          payload: { kind: "pi.model", model: `${provider}/${id}`, contextWindowTokens: contextWindow, ...(maxTokens ? { maxOutputTokens: maxTokens } : {}) },
        });
      }
      if (typeof d.sessionId === "string" && d.sessionId) {
        ctx.emit({
          type: "system",
          summary: "pi: Session gestartet",
          payload: {
            kind: "pi.session",
            piSessionId: d.sessionId,
            nativeSessionId: d.sessionId,
            ...(typeof d.sessionFile === "string" ? { sessionFile: d.sessionFile } : {}),
          },
        });
        if (!resumes.get(sessionId) && typeof d.sessionFile === "string") resumes.set(sessionId, { file: d.sessionFile, fork: false });
      }
    }
    return worker;
  }

  function buildArgs(prompt: string, model: string | undefined, first: boolean, resume?: { file: string; fork: boolean }): string[] {
    // pi -p hangs when stdin is a TTY (hub workers run under tmux) — route
    // through sh with stdin redirected from /dev/null, stdout stays piped.
    // BUG-0066: pi 1.4.0 has no `exec` subcommand — positionals are messages,
    // so `exec` became its own turn. `-p` is the headless mode; `--` keeps a
    // prompt starting with "-" from being read as a flag.
    const piArgs = [cfg.command, "-p", "--mode", "json"];
    if (resume) piArgs.push(resume.fork ? "--fork" : "--session", resume.file);
    else if (!first) piArgs.push("--continue");
    if (model) piArgs.push("--model", model);
    piArgs.push(...askArgs, ...planArgs, ...cfg.extraArgs, "--", prompt);
    const cmdline = piArgs.map((a) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(a) ? a : "'" + a.replace(/'/g, "'\\''") + "'")).join(" ");
    return ["sh", "-c", cmdline + " </dev/null"];
  }

  function attach(ctx: AdapterContext, proc: WorkerProcess, meta: SessionMeta) {
    // Reset per new process: a stale `healthy=false` from a *previous*
    // one-shot turn's abnormal exit must not stick once a fresh process
    // (this steer()'s continuation) actually ran and exited cleanly —
    // same BUG-0008/BUG-0076 lesson as adapter-claude: pi is one-shot per
    // turn, the session between turns is idle, not down.
    meta.healthy = true;
    // BUG-0065: `--mode json` streams thinking, tool calls and results;
    // each finished block is emitted live instead of one text at exit.
    // ADR-0083: hat der Hub `ctx.stream`, gehen die Deltas zusätzlich als
    // transiente Frames raus — echtes Streaming statt clientseitigem Nachtippen.
    const live = ctx.stream ? createLivePump((f) => ctx.stream?.(f)) : undefined;
    const stream = createPiStream(live);
    let stderr = "";
    procs.set(ctx.sessionId, proc);
    proc.onStdout((chunk: string) => {
      for (const event of stream.push(chunk)) ctx.emit(event);
    });
    proc.onStderr((chunk: string) => {
      stderr = (stderr + chunk).slice(-2000);
      ctx.log("warn", "pi stderr", { chunk: chunk.slice(0, 500) });
    });
    proc.onExit((code: number | null) => {
      meta.busy = false;
      for (const event of stream.end()) ctx.emit(event);
      live?.close(); // offene Timer weg; ein unvollendeter Block hat keine Frames mehr
      // JSON mode keeps stdout for records only — a failing pi says why on
      // stderr, which must not stay in the log alone (fail loud).
      if (code !== 0 && code !== null && stderr.trim()) ctx.emit(providerErrorEvent("pi", stderr.trim()));
      ctx.emit({ type: "system", summary: "pi: turn finished", payload: { kind: "pi.turn_end", code: code ?? 0 } });
      if (code !== 0 && code !== null) meta.healthy = false;
      if (procs.get(ctx.sessionId) === proc) procs.delete(ctx.sessionId);
    });
  }

  /** After the first turn of a fork the copy is the session pi continues in this project (`--continue`). */
  function settleFork(sessionId: string): void {
    if (resumes.get(sessionId)?.fork) resumes.delete(sessionId);
  }

  return { modellFenster, startWorker, steuereProzess, buildArgs, attach, settleFork };
}
