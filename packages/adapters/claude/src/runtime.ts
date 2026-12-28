import type { AdapterContext, Ack, PromptAttachment, WorkerProcess } from "@ancientvoid/contracts";
import { promptWithAttachments } from "@ancientvoid/contracts";
import { createLivePump, type StreamKind } from "@ancientvoid/contracts";
import { normalizeClaudeLine } from "./normalize.ts";
import { claudeStreamDelta } from "./stream-envelope.ts";
import { answerDirectControl, usesDirectControl } from "./control-request.ts";
import { isolatedReviewEvent, isolationVerdict } from "./isolated.ts";
import { bypassesPermissions } from "./config.ts";
import { LAUNCH_CONSENT, knowsLaunchConsent } from "./consent.ts";
import type { ClaudeCore, LiveClaude, SessionMeta } from "./config.ts";
import { exitSettleAt } from "./one-turn.ts";

/** Entfernt eine Flagge samt Wert aus einer Argumentliste (`--flag` gefolgt von einem Wert). */
function withoutFlag(list: readonly string[], flag: string): string[] {
  return list.filter((a, i, all) => a !== flag && all[i - 1] !== flag);
}

export function createRuntime(k: ClaudeCore) {
  const { cfg, procs, sessions, idleReported } = k;


  /** `agent` is only ever passed on the initial (non-resume) spawn — see ClaudeSessionArgs' doc comment
   * for `agent`. `model` rides on the resumed spawn, too: `claude --resume` takes a switch (T1.6-6, live
   * gegen 2.1.288) — and keeps it. Measured 2026-12-17 against 2.1.351 (T117.5): a later `--resume`
   * without `--model` continues on the last turn's model. So the session's durable choice (`meta.model`)
   * is named on every normal spawn; the one-turn process (ADR-0155 §2, one-turn.ts) is the only spawn
   * that deliberately runs another model. `skill` is applied by the caller wrapping `prompt` before
   * calling this (applies to every turn). */
  const askHub = cfg.permissionPrompts === "hub" && !bypassesPermissions(cfg.extraArgs);
  const directControl = usesDirectControl(cfg.command, cfg.controlResponse);

  /** ADR-0018 §3: route permission prompts to the hub, when it offers a
   * bridge. Without one (a hub that doesn't), say so in the tail. */
  async function permissionArgs(ctx: AdapterContext): Promise<string[]> {
    if (directControl || !askHub) return [];
    const bridge = await ctx.permissionBridge?.();
    if (!bridge) {
      ctx.emit({ type: "system", summary: "claude: keine Freigabe-Brücke — Tools, die fragen müssten, werden abgelehnt", payload: { kind: "claude.no_permission_bridge" } });
      return [];
    }
    return ["--mcp-config", bridge.mcpConfigPath, "--permission-prompt-tool", bridge.toolName];
  }

  /** A human may take minutes to answer — claude must not give up on the
   * bridge's tool call before the hub's own timeout does. */
  function workerEnv(env: Record<string, string> | undefined): { env: Record<string, string> } | undefined {
    const settings = {
      ...(cfg.planTools ? { CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" } : {}),
      ...env,
      ...(cfg.autoCompactAtPercent === undefined ? {} : { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: String(cfg.autoCompactAtPercent) }),
      ...(askHub ? { MCP_TOOL_TIMEOUT: String(60 * 60_000) } : {}),
    };
    return Object.keys(settings).length ? { env: settings } : undefined;
  }

  function buildArgs(
    resumeSessionId?: string,
    agent?: string,
    model?: string,
    extra: string[] = [],
    mode?: string,
    modelOnResume = false,
    fork = false,
    partial = false,
    /** ADR-0155 §2: mit Prompt endet der Prozess nach genau diesem Zug (One-Shot-Print-Mode) — er nimmt ihn als Argument, nicht auf stdin. */
    prompt?: string,
  ): string[] {
    // ADR-0098: streaming input — the prompt travels as NDJSON on stdin,
    // never in argv. That is what makes steering into a running turn
    // possible at all (BUG-0235); -p stays, it only selects print mode.
    // Der Einmalzug ist der einzige Spawn mit Prompt im Argv: sein Prozess soll mit dem Zug enden, und
    // unter dem tmux-Runner sieht ein stdin-Kanal nie EOF.
    const args = ["-p", ...(prompt === undefined ? ["--input-format", "stream-json"] : []), "--output-format", "stream-json", "--verbose", ...extra];
    // ADR-0083: der Hub kann Frames empfangen — dann verlangt claude die expliziten
    // Teil-Nachrichten, sonst kommen die Deltas nie an (nur die fertigen Blöcke).
    if (partial) args.push("--include-partial-messages");
    if (resumeSessionId) args.push("--resume", resumeSessionId);
    if (resumeSessionId && fork) args.push("--fork-session");
    if (agent && !resumeSessionId) args.push("--agent", agent);
    if (model && (!resumeSessionId || modelOnResume)) args.push("--model", model);
    // ADR-0033: the session's mode beats an operator's --permission-mode in extraArgs.
    let tail = cfg.extraArgs;
    if (mode) {
      args.push("--permission-mode", mode);
      tail = withoutFlag(tail, "--permission-mode");
    }
    // BUG-0488: „Alles erlauben“ bleibt im laufenden Prozess wählbar — Claude Code nimmt den Wechsel nur in einem
    // Prozess an, der mit der Einwilligung startete. Ohne sie steht der Modus erst nach einem Neustart des Prozesses.
    // Der Einmalzug (sein Prompt steht im Argv) hat keinen Steuerkanal; sein Modus steht bei jedem Start fest.
    if (prompt === undefined && knowsLaunchConsent(cfg.command)) args.push(LAUNCH_CONSENT);
    // Die Einmalwahl gewinnt gegen ein --model der Registrierung (dessen Wert ist der Katalog-Default).
    if (prompt !== undefined) tail = withoutFlag(tail, "--model");
    const full = [cfg.command, ...args, ...tail];
    return prompt === undefined ? full : [...full, prompt];
  }

  /** ADR-0098: one user message on the streaming-input channel (NDJSON). */
  function stdinLine(text: string): string {
    return `${JSON.stringify({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null })}\n`;
  }

  /** ADR-0098/ADR-0013-Nachtrag: der Prompt geht auf den stdin-Kanal und
   * meldet den Zugbeginn — Zugende meldet das result-Event des Streams. */
  function sendPrompt(proc: WorkerProcess, text: string, ctx: AdapterContext): void {
    proc.write(stdinLine(text));
    startTurn(proc, ctx);
  }

  /** Meldet den Zugbeginn — nach der stdin-Zeile des Streaming-Prozesses, nach dem Spawn des Einmal-Prozesses
   * (sein Prompt steht im Argv). Zugende meldet das result-Event bzw. der Exit. */
  function startTurn(proc: WorkerProcess, ctx: AdapterContext): void {
    idleReported.delete(proc);
    ctx.turn?.("working");
  }

  function withSkill(prompt: string, skill: string | undefined): string {
    return skill ? `/${skill}\n\n${prompt}` : prompt;
  }

  /** T7.10: claude reads images and PDFs itself (Read tool) — it gets the
   * path and access to the folder; other files come with their text. */
  function withAttachments(prompt: string, attachments: readonly PromptAttachment[] | undefined): { prompt: string; dirs: string[] } {
    if (!attachments?.length) return { prompt, dirs: [] };
    const native = new Set(attachments.filter((a) => a.kind === "image" || a.kind === "pdf").map((a) => a.id));
    const dirs = [...new Set(attachments.map((a) => a.path.slice(0, a.path.lastIndexOf("/"))))];
    return { prompt: promptWithAttachments(prompt, attachments, native), dirs };
  }

  /** Hintergrundaufgaben (ADR-0074, erster Meldeweg): `task_started` mit `task_type` local_bash ist eine
   * Hintergrund-Shell („job“), alles andere ein Subagent. Ein Ende kommt als `task_notification` oder als
   * `task_updated` mit `patch.status`. Was davon eine unbekannte Form hat, wird sichtbar (AC-P123-12). */
  function reportTask(task: { task_id?: unknown; description?: unknown; status?: unknown; task_type?: unknown; patch?: { status?: unknown } }, subtype: string, kinds: Map<string, "job" | "agent">, ctx: AdapterContext): void {
    const unknown = (detail: string) => ctx.emit({
      type: "system",
      summary: `claude: ${detail} (${subtype}) — Hintergrundarbeit nicht im Register`,
      payload: { kind: "claude.unknown_task_event", subtype, ...(typeof task.task_id === "string" ? { task_id: task.task_id } : {}), keys: Object.keys(task) },
    });
    if (subtype !== "task_started" && subtype !== "task_progress" && subtype !== "task_updated" && subtype !== "task_notification") { unknown("unbekannte Aufgabenmeldung"); return; }
    if (typeof task.task_id !== "string") { unknown("Aufgabenmeldung ohne Kennung"); return; }
    const id = `task:${task.task_id}`;
    if (subtype === "task_started") {
      const kind = task.task_type === "local_bash" ? "job" : "agent";
      kinds.set(id, kind);
      ctx.activity?.({ id, kind, state: "running", ...(typeof task.description === "string" ? { label: task.description.slice(0, 160) } : {}) });
    } else if (subtype === "task_notification") {
      ctx.activity?.({ id, kind: kinds.get(id) ?? "agent", state: task.status === "completed" ? "completed" : "failed" });
    } else if (subtype === "task_updated" && typeof task.patch?.status === "string") {
      // Beobachtet sind nur „completed“ und „failed“, jeweils mit `end_time`. Ein laufender Stand ist kein Ende:
      // Er ließe die Aufgabe als fehlgeschlagen und damit die Session als Fehler enden.
      if (task.patch.status === "pending" || task.patch.status === "running") return;
      ctx.activity?.({ id, kind: kinds.get(id) ?? "agent", state: task.patch.status === "completed" ? "completed" : "failed" });
    }
  }

  /** Wires a spawned claude process's stdout/stderr/exit into ctx.emit(). */
  function attach(sessionId: string, proc: WorkerProcess, ctx: AdapterContext, meta: SessionMeta, oneTurn = false): void {
    // Reset per new process: a stale `healthy=false` from a *previous*
    // one-shot turn's abnormal exit must not stick forever once a fresh
    // process (this steer()'s resume) is actually running.
    meta.healthy = true;
    const pending = new Map<string, (ack: Ack) => void>();
    const worker: LiveClaude = {
      proc,
      // ADR-0155 §2 (T117.5): der Einmal-Prozess — kein Eingabekanal, endet mit seinem Zug.
      ...(oneTurn ? { oneTurn: true } : {}),
      control: (request) => new Promise<Ack>((resolve) => {
        const id = crypto.randomUUID();
        const done = (ack: Ack) => {
          clearTimeout(timer);
          pending.delete(id);
          resolve(ack);
        };
        const timer = setTimeout(() => done({ ok: false, detail: "Claude hat die Einstellung nicht bestätigt." }), 5_000).unref();
        pending.set(id, done);
        try {
          proc.write(`${JSON.stringify({ type: "control_request", request_id: id, request })}\n`);
        } catch (err) {
          done({ ok: false, detail: String(err).slice(0, 300) });
        }
      }),
    };
    procs.set(sessionId, worker);
    sessions.set(sessionId, meta);
    // ADR-0083: claude sendet echte Deltas in `stream_event`-Hüllen. Mit Stream-Kanal
    // gehen sie gebündelt als Frames raus; ohne Kanal bleibt die alte Hüllen-Meldung —
    // nichts geht verloren, der fertige Block kommt in beiden Fällen.
    const live = ctx.stream ? createLivePump((f) => ctx.stream?.(f)) : undefined;
    const blockStream = new Map<number, StreamKind>();
    // Die Art einer Aufgabe vom Start bis zu ihrem Ende melden, auch wenn der Adapter die Art nicht kennt.
    const taskKinds = new Map<string, "job" | "agent">();

    let buffer = "";
    let mainModel: string | undefined;
    // ADR-0155 §3 (T117.10): bei einem isolierten Auftrag kommt die Bestätigung aus dem Lauf — Init-Zeile und Hook-Meldungen.
    let hooksRan = false;
    let confirmed = false;
    const onStdout = (chunk: string): void => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        if (!rawLine.trim()) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawLine);
        } catch {
          // Claude CLI prints some failures as plain text (not stream-json),
          // e.g. "Error: No deferred tool marker found in the resumed session…"
          // Surface those READABLY instead of a cryptic "non-JSON stdout line".
          const text = rawLine.trim();
          if (text.startsWith("Error:")) {
            const resumeStale = text.includes("No deferred tool marker found");
            ctx.emit({
              type: "system",
              summary: resumeStale
                ? "claude: Resume fehlgeschlagen — die Session hatte eine offene (verwaiste) Tool-Freigabe. Neue Nachricht senden oder Session neu starten."
                : `claude: CLI-Fehler — ${text.slice(0, 200)}`,
              payload: { kind: "claude.cli_error", resumeStale, line: text.slice(0, 500) },
            });
          } else {
            ctx.emit({
              type: "system",
              summary: "claude: non-JSON stdout line",
              payload: { line: rawLine.slice(0, 500) },
            });
          }
          continue;
        }
        // Der Lauf eines isolierten Auftrags ist nicht fortsetzbar (`--no-session-persistence`) — seine native ID bleibt unerwähnt.
        if (parsed && typeof parsed === "object" && "session_id" in parsed && !meta.isolatedReview) {
          const sid = (parsed as { session_id?: unknown }).session_id;
          if (typeof sid === "string" && sid !== meta.resumeSessionId) {
            meta.resumeSessionId = sid;
            ctx.emit({
              type: "system",
              summary: `Claude · Session ${sid}`,
              payload: { kind: "claude.native_session", nativeSessionId: sid },
            });
          }
        }
        if (!parsed || typeof parsed !== "object") {
          for (const event of normalizeClaudeLine(parsed)) ctx.emit(event);
          continue;
        }
        if ("type" in parsed && parsed.type === "control_request" && directControl) {
          void answerDirectControl(parsed as Record<string, unknown>, (line) => proc.write(line), ctx, askHub);
          continue;
        }
        if ("type" in parsed && parsed.type === "control_response") {
          const reply = (parsed as { response?: { request_id?: unknown; subtype?: unknown; error?: unknown; response?: { model?: unknown } } }).response;
          const receive = typeof reply?.request_id === "string" ? pending.get(reply.request_id) : undefined;
          if (receive && reply?.subtype === "success") {
            if (typeof reply.response?.model === "string") mainModel = reply.response.model;
            receive({ ok: true });
          } else if (receive) {
            receive({ ok: false, detail: typeof reply?.error === "string" ? reply.error.slice(0, 300) : "Claude hat die Einstellung abgelehnt." });
          }
          continue;
        }
        const task = parsed as { type?: string; subtype?: string; model?: unknown; task_id?: unknown; description?: unknown; status?: unknown; queued_turn_count?: unknown; task_type?: unknown; patch?: { status?: unknown } };
        if (task.type === "system" && task.subtype === "init" && typeof task.model === "string") mainModel = task.model;
        if (meta.isolatedReview && task.type === "system" && typeof task.subtype === "string") {
          // Hooks melden sich vor der Init-Zeile (SessionStart, UserPromptSubmit) oder nach ihr (Stop) — ein Hook nach der
          // Bestätigung widerruft sie.
          if (task.subtype.startsWith("hook_")) hooksRan = true;
          if (task.subtype === "init" || (hooksRan && confirmed)) {
            const verdict = isolationVerdict(parsed as Record<string, unknown>, hooksRan);
            confirmed = verdict.confirmed;
            isolatedReviewEvent(meta.isolatedReview, verdict, ctx);
          }
        }
        if (task.type === "system" && typeof task.subtype === "string" && task.subtype.startsWith("task_")) reportTask(task, task.subtype, taskKinds, ctx);
        if (idleReported.has(proc) && proc.stdinMode !== "tty" && (task.type === "assistant" || task.type === "stream_event" || task.type === "user")) {
          idleReported.delete(proc);
          ctx.turn?.("working");
        }
        const part = live ? claudeStreamDelta(parsed as Record<string, unknown>) : null;
        if (part) {
          const kind = blockStream.get(part.index) ?? part.stream;
          if (part.inner === "start") blockStream.set(part.index, part.stream);
          else if (part.inner === "delta") live!.delta(kind, part.text);
          else {
            live!.end(kind);
            blockStream.delete(part.index);
          }
        } else {
          for (const event of normalizeClaudeLine(parsed, mainModel)) ctx.emit(event);
        }
        // ADR-0155 §2: das result des Einmal-Prozesses ist sein Zugende — ab hier wartet ein Prompt nur noch auf den Exit.
        if (task.type === "result" && worker.oneTurn) worker.turnEnded = true;
        if (task.type === "result" && proc.stdinMode !== "tty" &&
          !(typeof task.queued_turn_count === "number" && task.queued_turn_count > 0)) {
          idleReported.add(proc);
          ctx.turn?.("idle");
        }
      }
    };
    proc.onStdout(onStdout);

    proc.onStderr((chunk) => {
      ctx.log("warn", "claude stderr", { chunk: chunk.slice(0, 500) });
    });

    proc.onExit((code) => {
      // BUG-0394: Der Exit beendet stdout — eine letzte Zeile ohne \n steht noch
      // im Puffer und läuft wie jede vollständige Zeile durch die Auswertung
      // (ein abgebrochener Rest meldet sich als non-JSON stdout line).
      if (buffer) onStdout("\n");
      live?.close(); // ADR-0083: offene Frame-Timer weg, ein unvollendeter Block hat keine Frames mehr
      for (const done of pending.values()) done({ ok: false, detail: "Claude wurde vor der Bestätigung beendet." });
      if (code === 0 && proc.stdinMode === "tty") ctx.turn?.("idle");
      // Einmal-Prozess oder übernommener One-Shot: der nächste Spawn wartet, bis die Exit-Heuristik
      // des Hubs abgelaufen ist (one-turn.ts, EXIT_SETTLE_MS).
      if (worker.oneTurn || proc.stdinMode === "tty") meta.nextSpawnAt = exitSettleAt();
      // Drop the dead process reference (procs), but keep `meta` — it
      // carries resumeSessionId, which the *next* steer(prompt) needs.
      // ADR-0098: der Streaming-Prozess lebt über Zugenden hinweg — ein
      // sauberer Exit (code 0) ist das Ende des Prozesses, nicht der
      // Session: sie ist zwischen Prozessen idle, NOT down (BUG-0008).
      // Only an abnormal exit means the adapter is actually unhealthy
      // (BUG-0008: this used to set healthy=false unconditionally, so
      // T1.9's heartbeat flagged status="error" + adapter.down after
      // *every* successful turn — caught via a real end-to-end claude run,
      // never by the heartbeat's own test, which used a synthetic adapter
      // that never modeled one-shot-per-turn exit semantics).
      if (code !== 0 && code !== null) {
        meta.healthy = false;
        ctx.emit({ type: "system", summary: `claude: process exited with code ${code}`, payload: { code } });
      }
      if (procs.get(sessionId) === worker) procs.delete(sessionId);
    });
  }

  return { askHub, directControl, permissionArgs, workerEnv, buildArgs, stdinLine, sendPrompt, startTurn, withSkill, withAttachments, attach };
}
