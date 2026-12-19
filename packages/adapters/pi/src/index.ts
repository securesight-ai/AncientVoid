import { isCompactionCommand, type Adapter, type AdapterCapabilities, type AdapterContext, type Ack, type HealthReport, type ModelOption, type SessionHandle, type SessionSpec, type SteerInput, type WorkerProcess } from "@ancientvoid/contracts";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { modelsFromCommand, parseModelTable } from "@ancientvoid/models";
import { findSessionFile, isSessionId, readTranscript } from "./transcript.ts";
import { IMPORT_LIMIT, PiConfig, PiSessionArgs } from "./config.ts";
import type { PiCore, PiWorker, SessionMeta } from "./config.ts";
import { createRuntime } from "./runtime.ts";

export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const cfg: PiConfig = PiConfig.parse(config ?? {});
  /** Env für jeden pi-Prozess (Listing, Züge, Verdichtung): Konfiguration
   * `env` plus `envFiles` — wie ACP bleiben Schlüssel außerhalb der Config. */
  const env: Record<string, string> = { ...cfg.env };
  for (const [name, file] of Object.entries(cfg.envFiles)) env[name] = readFileSync(file.replace(/^~(?=\/)/, homedir()), "utf8").trim();
  const procs = new Map<string, WorkerProcess>();
  const sessions = new Map<string, SessionMeta>();
  const sessionModels = new Map<string, string | undefined>();
  const sessionsDir = cfg.sessionsDir ?? join(process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent"), "sessions");
  /** ADR-0041: an adopted session is addressed by its file (`pi --session <path>` also finds other projects'
   * sessions, an id does not); a fork uses `--fork` for its first turn only. */
  const resumes = new Map<string, { file: string; fork: boolean }>();

  const arbeiter = new Map<string, PiWorker>();
  const k: PiCore = { cfg, env, procs, sessions, sessionModels, sessionsDir, resumes, arbeiter };
  const { modellFenster, startWorker, steuereProzess, buildArgs, attach, settleFork } = createRuntime(k);

  const adapter: Adapter = {
    id: "pi",
    version: "0.1.0",

    /** ADR-0054/0060: Katalog aus `modelsCommand` oder, ohne Konfiguration, aus `pi --list-models`
     * (geprüft 2026-11-09, pi 1.4.0). */
    async models(): Promise<ModelOption[]> {
      // `pi --list-models` zeigt nur Provider mit nutzbarer Anmeldung (pi docs/models.md); ein eigener
      // `modelsCommand` liefert Zeilen `provider/model`.
      return cfg.modelsCommand ? modelsFromCommand(cfg.modelsCommand, { env }) : modelsFromCommand([cfg.command, "--list-models"], { env, parse: parseModelTable });
    },

    capabilities(): AdapterCapabilities {
      const steuern = cfg.mode === "rpc";
      return {
        promptDelivery: steuern ? "live" : "next-turn",
        // BUG-0261: Pi sicherte `midTurnInput: true` zu (ADR-0085) mit der Begruendung
        // „jeder Lenk-Aufruf ist ein eigener Lauf“. Genau dieser eigene Lauf ist ein
        // **zweiter Prozess auf dieselbe native Session** — gemessen 2026-11-23: drei
        // `pi -p --session <dieselbe Datei>` gleichzeitig, die sich im Arbeitsverzeichnis
        // gegenseitig überschrieben. Was ADR-0074 für Claude & Co. verbietet, galt bei
        // Pi nur wegen einer falschen Zusicherung. Im RPC-Modus entfällt der Grund:
        // ein Prozess, die Meldung kommt auf dem Steuerkanal an (`steer`/`prompt`).
        midTurnInput: steuern,
        commands: [{ name: "/compact", description: "Pi-Kontext der aktuellen Session komprimieren", scope: "steer" }],
        reasoning: true,
        tools: true,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "read-only",
        nativeResume: "native",
        // EPIC-P35 T35.3 (ADR-0036/0041/0044): `pi --session <id|file>` setzt
        // fort; die promptlose Übernahme (start ohne Prompt bleibt idle,
        // ADR-0041-Pfad in start()) macht „Weitermachen“ hub-fähig.
        resume: { argv: ["pi", "--session", "{sessionId}"], ref: "native", hub: true, auto: true },
        ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
        features: {
          followUp: true,
          interrupt: true,
          toolGate: "bypass",
          questions: false,
          modelChoice: "start",
          modelSwitch: true,
          permissionModes: [],
          skills: false,
          agents: false,
          images: false,
          files: false,
          contextFork: false,
        },
      };
    },

    async start(spec: SessionSpec, ctx: AdapterContext): Promise<SessionHandle> {
      if (spec.prompt && isCompactionCommand(spec.prompt)) throw new Error("pi: /compact erfordert eine gestartete Session");
      const args = PiSessionArgs.safeParse(spec.args);
      const resumeId = args.success ? args.data?.resumeSessionId : undefined;
      if (resumeId) {
        if (!isSessionId(resumeId)) throw new Error(`pi kann „${resumeId}" nicht fortsetzen — keine Session-ID (UUID).`);
        const file = findSessionFile(sessionsDir, resumeId);
        if (!file) throw new Error(`pi: Session ${resumeId.slice(0, 8)} nicht gefunden unter ${sessionsDir}`);
        resumes.set(ctx.sessionId, { file, fork: args.success && args.data?.forkSession === true });
        const events = readTranscript(file);
        const shown = events.length > IMPORT_LIMIT ? events.slice(-IMPORT_LIMIT) : events;
        ctx.emit({
          type: "system",
          summary: `pi: Verlauf aus der Session übernommen (${shown.length} von ${events.length} Events, ${resumeId.slice(0, 8)})`,
          payload: { kind: "pi.transcript_imported", session: resumeId, imported: shown.length, total: events.length },
        });
        for (const event of shown) ctx.emit(event);
        if (!spec.prompt?.trim()) {
          // ADR-0041: an adoption without a first prompt has no turn — like recover(), the next prompt resumes.
          sessions.set(ctx.sessionId, { healthy: true, busy: false });
          const model = spec.model ?? cfg.model;
          if (model) sessionModels.set(ctx.sessionId, model);
          return { sessionId: ctx.sessionId };
        }
      }
      const meta: SessionMeta = { healthy: true, busy: true };
      sessions.set(ctx.sessionId, meta);
      // T17-adjacent honesty (2026-10-26): the effective model must be
      // visible, not just configured — record it per session AND emit it
      // as an event, so the UI shows what actually runs even when the
      // default came from this registration's config.
      const model = spec.model ?? cfg.model;
      sessionModels.set(ctx.sessionId, model);
      if (model) {
        // ADR-0054: Fenster pro Modell auflösen — `contextWindows`-Map und Einzelwert
        // schlagen pi, pi schlägt die kuratierte Tabelle (ADR-0032, BUG-0297).
        const window = await modellFenster(model, ctx.log);
        ctx.emit({
          type: "system",
          summary: `pi: Modell ${model}`,
          payload: { kind: "pi.model", model, ...(window !== undefined ? { contextWindowTokens: window } : {}) },
        });
      }
      if (cfg.mode === "rpc") {
        // Ohne Prompt kein Prozess: ein Steuerprozess ohne erste Meldung würde nur
        // auf Eingabe warten und die Session auf `working` halten (e2e-Fund bei
        // Claude, 2026-11-20). Der nächste Lenk-Aufruf spawnt.
        if (!spec.prompt?.trim()) {
          const modelOhneZug = spec.model ?? cfg.model;
          if (modelOhneZug) sessionModels.set(ctx.sessionId, modelOhneZug);
          return { sessionId: ctx.sessionId };
        }
        const arbeiterNeu = await startWorker(ctx.sessionId, ctx, meta, model);
        arbeiterNeu.running = true;
        arbeiterNeu.rpc.send({ type: "prompt", message: spec.prompt });
        return {
          sessionId: ctx.sessionId,
          ...(arbeiterNeu.proc.pid !== undefined ? { pid: arbeiterNeu.proc.pid } : {}),
        };
      }
      // Config-Env plus die Env des Session-Starts (SessionSpec.env gewinnt, wie ACP).
      const spawnEnv = { ...env, ...spec.env };
      const proc = await ctx.spawnWorker(
        buildArgs(spec.prompt ?? "(Session startet — bitte bestätigen mit OK)", model, true, resumes.get(ctx.sessionId)),
        Object.keys(spawnEnv).length > 0 ? { env: spawnEnv } : undefined,
      );
      settleFork(ctx.sessionId);
      attach(ctx, proc, meta);
      return {
        sessionId: ctx.sessionId,
        ...(proc.pid !== undefined ? { pid: proc.pid } : {}),
      };
    },

    async steer(handle: SessionHandle, input: SteerInput, ctx: AdapterContext): Promise<Ack> {
      switch (input.kind) {
        case "prompt": {
          const meta = sessions.get(handle.sessionId);
          if (!meta) return { ok: false, detail: "pi: unbekannte Session" };
          if (cfg.mode === "rpc") {
            const arbeiterBestehend = arbeiter.get(handle.sessionId);
            const ziel = arbeiterBestehend ?? (await startWorker(handle.sessionId, ctx, meta, sessionModels.get(handle.sessionId)));
            if (ziel.settling) return { ok: false, detail: "pi: der vorige Zug prüft oder verdichtet noch den Kontext" };
            if (ziel.compactUncertain) {
              const status = await ziel.rpc.request("get_state", undefined, 2_000);
              const state = status.data as { isCompacting?: unknown } | undefined;
              if (!status.success || state?.isCompacting !== false) return { ok: false, detail: "pi: Status der letzten Verdichtung ist noch unklar" };
              ziel.compactUncertain = false;
            }
            if (isCompactionCommand(input.text)) {
              if (input.text.trim() !== "/compact" || input.attachments?.length) {
                return { ok: false, detail: "pi: /compact nimmt keine Argumente oder Anhänge an" };
              }
              const kompakt = await ziel.rpc.request("compact", undefined, 120_000);
              return kompakt.success ? { ok: true } : { ok: false, detail: `pi: /compact — ${kompakt.error ?? "abgelehnt"}` };
            }
            if (input.attachments?.length) {
              return { ok: false, detail: "pi: Anhänge im Steuerprozess noch nicht möglich — bitte Pfad oder URL im Text nennen" };
            }
            // Läuft ein Zug, ist die Meldung eine **Lenkung**: pi stellt sie nach dem
            // laufenden Tool-Aufruf vor den nächsten Modell-Aufruf (pi docs/rpc.md).
            // Zwischendrin ist es ein normaler Prompt im selben Prozess.
            ziel.rpc.send(ziel.running ? { type: "steer", message: input.text } : { type: "prompt", message: input.text });
            meta.busy = true;
            return { ok: true };
          }
          // BUG-0261: reserve the session before awaiting a process spawn.
          if (meta.busy) {
            ctx.log("warn", "pi: Prompt abgelehnt — ein Lauf läuft bereits", { sessionId: handle.sessionId });
            return { ok: false, detail: "ein pi-Lauf läuft bereits — Meldung bitte vormerken" };
          }
          const model = sessionModels.get(handle.sessionId);
          const resume = resumes.get(handle.sessionId);
          const compact = isCompactionCommand(input.text);
          let args: string[];
          let file: string | null = null;
          if (compact) {
            if (input.text.trim() !== "/compact" || input.attachments?.length) {
              return { ok: false, detail: "pi: /compact nimmt keine Argumente oder Anhänge an" };
            }
            if (resume?.fork) return { ok: false, detail: "pi: vor /compact erst die Session-Kopie mit einem Prompt anlegen" };
            file = resume?.file ?? (ctx.nativeSessionId ? findSessionFile(sessionsDir, ctx.nativeSessionId) : null);
            if (!file) return { ok: false, detail: "pi: native Session-Datei für /compact fehlt" };
            args = [process.execPath, fileURLToPath(new URL("./compact-worker.ts", import.meta.url)), cfg.command, file, ...cfg.extraArgs];
            if (model) args.push("--model", model);
          } else {
            args = buildArgs(input.text, model, false, resume);
          }
          meta.busy = true;
          try {
            const proc = await ctx.spawnWorker(args, Object.keys(env).length > 0 ? { env } : undefined);
            if (file) resumes.set(handle.sessionId, { file, fork: false });
            settleFork(handle.sessionId);
            attach(ctx, proc, meta);
          } catch (err) {
            meta.busy = false;
            throw err;
          }
          return { ok: true };
        }
        case "stop":
          await adapter.stop(handle, ctx);
          return { ok: true };
        case "park": {
          await arbeiter.get(handle.sessionId)?.proc.kill("SIGTERM");
          await procs.get(handle.sessionId)?.kill("SIGTERM");
          return { ok: true };
        }
        case "configure": {
          const model = input.model?.trim();
          const split = model?.indexOf("/") ?? -1;
          if (!model || split < 1 || split === model.length - 1 || input.permissionMode !== undefined || !sessions.has(handle.sessionId)) {
            return { ok: false, detail: "pi: Modell als provider/id angeben" };
          }
          const worker = arbeiter.get(handle.sessionId);
          if (worker) {
            if (worker.running || worker.settling || worker.compactUncertain) return { ok: false, detail: "pi: Bitte das Zugende abwarten" };
            const ack = await worker.rpc.request("set_model", { provider: model.slice(0, split), modelId: model.slice(split + 1) }, 10000);
            if (!ack.success) return { ok: false, detail: ack.error ?? "pi: Modellwechsel abgelehnt" };
          }
          sessionModels.set(handle.sessionId, model);
          return { ok: true };
        }
        case "resume":
          return { ok: false, detail: "pi: resume needs a prompt — steer with kind: 'prompt' instead" };
      }
    },

    async status(handle: SessionHandle): Promise<HealthReport> {
      const meta = sessions.get(handle.sessionId);
      if (!meta) return { state: "down", detail: "no live process" };
      return { state: meta.healthy ? "healthy" : "down", lastSeen: new Date().toISOString() };
    },

    /** ADR-0041: after a hub restart the session is still addressable by the id it announced. */
    async recover(sessionId: string, _lastSeq: number, ctx: AdapterContext): Promise<SessionHandle | null> {
      const native = ctx.nativeSessionId;
      if (!native) return null;
      const file = findSessionFile(sessionsDir, native);
      if (!file) return null;
      resumes.set(sessionId, { file, fork: false });
      // BUG-0209: pi läuft one-shot je Zug. Der Hub muss wissen, ob der Worker des offenen
      // Zugs den Neustart überlebt hat — sonst stand die Session ewig auf `working`, obwohl
      // niemand mehr lief (kein Adoptions-Ergebnis → adopted=false → Zug wird unterbrochen).
      const proc = (await ctx.adoptWorker?.(cfg.mode === "rpc" ? { persistent: true } : undefined)) ?? null;
      const meta: SessionMeta = { healthy: true, busy: proc !== null };
      sessions.set(sessionId, meta);
      sessionModels.set(sessionId, ctx.model ?? cfg.model);
      if (proc) {
        // RPC-Sitzung: der überlebende Prozess redet JSONL. Ihn wie einen
        // One-Shot-Lauf anhängen würde sein Protokoll missverstehen — und
        // Lenken wäre nach dem Neustart tot.
        if (cfg.mode === "rpc") await steuereProzess(sessionId, ctx, meta, proc);
        else attach(ctx, proc, meta);
      }
      return { sessionId, ...(proc?.pid !== undefined ? { pid: proc.pid } : {}) };
    },

    async stop(handle: SessionHandle, ctx: AdapterContext): Promise<void> {
      const steuernd = arbeiter.get(handle.sessionId);
      if (steuernd) {
        // pi docs/rpc.md: `abort` bricht ab **und wartet**, bis die Sitzung leerläuft.
        const abbruch = await steuernd.rpc.request("abort", undefined, 20_000);
        if (!abbruch.success) ctx.log("warn", "pi: abort fehlgeschlagen", { detail: abbruch.error ?? "" });
        await steuernd.proc.kill("SIGTERM");
        arbeiter.delete(handle.sessionId);
      }
      await procs.get(handle.sessionId)?.kill("SIGTERM");
      procs.delete(handle.sessionId);
      sessions.delete(handle.sessionId);
      sessionModels.delete(handle.sessionId);
      resumes.delete(handle.sessionId);
    },
  };

  return adapter;
}
