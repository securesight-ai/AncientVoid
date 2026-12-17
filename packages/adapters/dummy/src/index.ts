import { z } from "zod";
import type {
  Adapter,
  AdapterCapabilities,
  AdapterContext,
  Ack,
  HealthReport,
  SessionHandle,
  SessionSpec,
  SteerInput,
} from "@ancientvoid/contracts";
import { EVENT_TYPES, SecondOpinionArgs, providerErrorEvent, type EventType } from "@ancientvoid/contracts";

/**
 * Dummy adapter — the reference implementation of the Adapter contract.
 *
 * It generates synthetic NormalizedEvents at a configurable rate, cycling
 * through all event types, with optional giant payloads (K5 blob tests).
 * Used for: hub development without real CLIs, load tests (K8), crash
 * recovery drills (K7), and as a template for real adapters.
 *
 * Config (via hub.config.json → adapters[].config):
 *   eventsPerSecond: 1–100 (default 5)
 *   cycleTypes: emit all event types in rotation (default true)
 *   giantEvery: emit a giant payload every N events (0 = never, default 0)
 *   giantBytes: size of giant payloads (default 1 MB)
 *   autoStopAfterEvents: stop generation after N events (0 = endless)
 *   failStart: throw on start (error-path testing)
 *   resumeOnRecover: restart generation after hub crash (default true)
 *   turnModel: carrier of the one-turn model tests (ADR-0155, default false):
 *     features.turnModel "restart", a model report per turn, args.turnModel /
 *     args.oneTurn at start, and a prompt containing FEHLER fails its turn
 *
 * ADR-0155 §3 (EPIC-P117 T117.10): nothing here is executable — no worker, no
 * file, no shell — so the dummy always reports `isolatedReview` and confirms
 * a start with `args.secondOpinion` (a second-opinion target) as its first event.
 */

const DummyConfig = z.object({
  /** P27 synthetic native-resume declaration, enabled only in test configs. */
  hubResume: z.boolean().default(false),
  /** ADR-0155 (EPIC-P117 T117.3): der Dummy ist Träger der Tests zur Einmalwahl. Nur hiermit
   * meldet er `turnModel: "restart"` — ohne Schalter bleibt alles, wie es war. */
  turnModel: z.boolean().default(false),
  eventsPerSecond: z.number().int().min(1).max(100).default(5),
  cycleTypes: z.boolean().default(true),
  giantEvery: z.number().int().min(0).default(0),
  giantBytes: z.number().int().min(4096).default(1024 * 1024),
  autoStopAfterEvents: z.number().int().min(0).default(0),
  /** ADR-0083: jeder assistant-Block geht als zwei Live-Frames raus (zweiter final),
   * bevor das Block-Ereignis kommt — determinische Quelle fuer Hub-/E2E-Tests. */
  liveFrames: z.boolean().default(false),
  /** ADR-0083: verzögert das Block-Ereignis um N ms nach den Frames — damit ein
   * E2E-Test die wachsende Live-Blase tatsaechlich beobachten kann. */
  blockLeadMs: z.number().int().min(0).default(0),
  /** ADR-0083: denkt der Adapter auch live (thinking-Frames)? Aus, weil sonst alle
   * bestehenden Frame-Zaehlungen ihre Zahlen behalten. */
  liveThinkingFrames: z.boolean().default(false),
  /** BUG-0207: Anzahl Frames pro Block. >2 verteilt den Text ueber die Zeit wie ein
   * echtes LLM — Tests sehen damit die Phase, in der Frames laufen aber keine neuen
   * Ereignisse eintreffen. 2 erhaelt die bisherige Zwei-Frame-Form exakt. */
  liveChunks: z.number().int().min(2).max(300).default(2),
  /** BUG-0207: Abstand der Frames in ms (0 = alle sofort, wie bisher). */
  liveChunkDelayMs: z.number().int().min(0).max(2000).default(0),
  failStart: z.boolean().default(false),
  resumeOnRecover: z.boolean().default(true),
});
type DummyConfig = z.infer<typeof DummyConfig>;

const TYPE_CYCLE: EventType[] = [
  "user",
  "thinking",
  "assistant",
  "tool_use",
  "tool_result",
  "assistant",
  "system",
];

interface DummyHandle extends SessionHandle {
  meta: {
    running: boolean;
    emitted: number;
    timer?: NodeJS.Timeout;
    /** ADR-0155: mit `args.oneTurn` gestartet — die Arbeit endet nach dem ersten Ereignis. */
    oneTurn?: true;
  };
}

export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const cfg = DummyConfig.parse(config ?? {});
  const handles = new Map<string, DummyHandle>();

  const adapter: Adapter = {
    id: "dummy",
    version: "0.1.0",

    capabilities(): AdapterCapabilities {
      // ADR-0042 (EPIC-P25): one sample command so contract tests and E2E
      // can exercise the whole pipe — a test double, not a claim about a CLI.
      return { ...(cfg.hubResume ? { resume: { argv: ["dummy", "--resume", "{sessionId}"], ref: "native" as const, hub: true as const, auto: true as const } } : {}), reasoning: true, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: cfg.hubResume ? "native" : "none", commands: [{ name: "/compact", description: "Kontext komprimieren (Testdouble)", scope: "both" }], features: { followUp: true, interrupt: true, toolGate: "none", questions: false, modelChoice: "none", modelSwitch: false, ...(cfg.turnModel ? { turnModel: "restart" as const } : {}), permissionModes: [], skills: false, agents: false, images: false, files: false, contextFork: false, isolatedReview: true } };
    },

    async start(_spec: SessionSpec, ctx: AdapterContext): Promise<SessionHandle> {
      if (cfg.hubResume) {
        if (_spec.args?.resumeSessionId && _spec.args.resumeSessionId !== ctx.sessionId) throw new Error("dummy: unknown native session id");
        ctx.emit({ type: "system", summary: "dummy native identity", payload: { nativeSessionId: ctx.sessionId } });
      }
      if (cfg.failStart) throw new Error("dummy adapter: configured failStart=true");
      // ADR-0155 §3: das isolierte Ziel — `args.secondOpinion` streng geprüft, bevor ein Handle entsteht,
      // die Form als erstes Ereignis bestätigt (nichts im Dummy ist ausführbar).
      if (_spec.args?.secondOpinion !== undefined) {
        const isolated = SecondOpinionArgs.safeParse(_spec.args.secondOpinion);
        if (!isolated.success) throw new Error("dummy: args.secondOpinion muss { requestId, sourceSessionId } sein");
        ctx.emit({
          type: "system",
          summary: "dummy: isolierte Zweitmeinung bestätigt",
          payload: { kind: "dummy.isolated_review", requestId: isolated.data.requestId, confirmed: true },
        });
      }
      // ADR-0155: args prüfen, bevor ein Handle entsteht — ein ungültiges Argument darf kein
      // laufendes Handle ohne Arbeit hinterlassen.
      const turnModel = cfg.turnModel ? turnModelOf(_spec.args?.turnModel) : null;
      const oneTurn = cfg.turnModel && _spec.args?.oneTurn === true;
      const handle: DummyHandle = {
        sessionId: ctx.sessionId,
        meta: { running: true, emitted: 0, ...(oneTurn ? { oneTurn: true as const } : {}) },
      };
      handles.set(handle.sessionId, handle);
      if (cfg.turnModel) bookTurnModel(ctx, turnModel);
      if (cfg.turnModel && failsTurn(_spec.prompt)) failTurn(handle, ctx);
      else startGenerating(handle, ctx);
      return handle;
    },

    async steer(handle: SessionHandle, input: SteerInput, ctx: AdapterContext): Promise<Ack> {
      const h = handles.get(handle.sessionId);
      if (!h) return { ok: false, detail: "unknown handle" };
      switch (input.kind) {
        case "prompt": {
          // Ohne die Fähigkeit bindet der Dummy das Modell an keinen Zug — dann wird
          // nicht still auf die dauerhafte Wahl ausgewichen, sondern abgelehnt (wie configure).
          if (input.model !== undefined && !cfg.turnModel) {
            return { ok: false, detail: "dummy: Das Modell lässt sich nicht für einen einzelnen Zug wählen (turnModel ist aus)" };
          }
          if (cfg.turnModel) bookTurnModel(ctx, input.model ?? null);
          // The hub records the user's prompt itself; this only shows what
          // reached the adapter (including a skill chain in front).
          ctx.emit({
            type: "system",
            summary: `steer: ${input.text.slice(0, 120)}`,
            payload: { kind: "dummy.prompt", text: input.text },
          });
          if (cfg.turnModel && failsTurn(input.text)) failTurn(h, ctx);
          return { ok: true };
        }
        case "configure":
          return { ok: false, detail: "dummy: Modus und Modell lassen sich in dieser Session nicht wechseln" };
        case "resume":
          if (!h.meta.running) {
            h.meta.running = true;
            startGenerating(h, ctx);
          }
          return { ok: true };
        case "park":
          stopGenerating(h);
          return { ok: true };
        case "stop":
          stopGenerating(h);
          return { ok: true };
      }
    },

    async status(handle: SessionHandle): Promise<HealthReport> {
      const h = handles.get(handle.sessionId);
      if (!h) return { state: "down", detail: "no live handle" };
      return {
        state: h.meta.running ? "healthy" : "degraded",
        lastSeen: new Date().toISOString(),
      };
    },

    async stop(handle: SessionHandle): Promise<void> {
      const h = handles.get(handle.sessionId);
      if (h) stopGenerating(h);
      handles.delete(handle.sessionId);
    },

    async recover(sessionId: string, _lastSeq: number, ctx: AdapterContext): Promise<SessionHandle | null> {
      if (!cfg.resumeOnRecover) return null;
      const handle: DummyHandle = {
        sessionId,
        meta: { running: true, emitted: 0 },
      };
      handles.set(sessionId, handle);
      ctx.emit({ type: "system", summary: "dummy: generation restarted after recovery", payload: {} });
      startGenerating(handle, ctx);
      return handle;
    },
  };

  /** Frame-Teile eines Blocks: bei liveChunks=2 exakt die bisherige Zwei-Frame-Form. */
  function frameParts(label: string, defaultTail: string): string[] {
    if (cfg.liveChunks <= 2) return [`${label} `, defaultTail];
    const parts = [`${label} `];
    for (let i = 1; i < cfg.liveChunks; i++) parts.push(`Abschnitt ${i} fuellt die Zeile mit Denkworten `);
    return parts;
  }

  /** BUG-0207: Frames zeitlich verteilt — delayMs 0 sendet alle sofort (altes Verhalten). */
  function streamFrames(ctx: AdapterContext, turnId: string, kind: "thinking" | "assistant", parts: string[]): void {
    const send = (i: number) => ctx.stream?.({ turnId, stream: kind, seq: i, text: parts[i]!, final: i === parts.length - 1 });
    if (cfg.liveChunkDelayMs <= 0) {
      for (let i = 0; i < parts.length; i++) send(i);
      return;
    }
    let i = 0;
    const step = () => {
      if (ctx.signal.aborted || i >= parts.length) return;
      send(i++);
      if (i < parts.length) setTimeout(step, cfg.liveChunkDelayMs);
    };
    step();
  }

  function startGenerating(handle: DummyHandle, ctx: AdapterContext): void {
    const interval = Math.max(10, Math.floor(1000 / cfg.eventsPerSecond));
    const timer = setInterval(() => {
      if (!handle.meta.running || ctx.signal.aborted) {
        stopGenerating(handle);
        return;
      }
      const n = ++handle.meta.emitted;
      const type = cfg.cycleTypes
        ? TYPE_CYCLE[(n - 1) % TYPE_CYCLE.length]!
        : "assistant";
      if (cfg.giantEvery > 0 && n % cfg.giantEvery === 0) {
        const data = "x".repeat(cfg.giantBytes);
        void ctx.blob(data).then((blob) => {
          ctx.emit({
            type: "tool_result",
            summary: `giant output ${blob.bytes} B → blob`,
            payload: { note: "offloaded via ctx.blob", bytes: blob.bytes },
            blobRef: `sha256:${blob.hash}`,
          });
        });
        return;
      }
      const payload: Record<string, unknown> = { n, type, adapter: "dummy" };
      // TYPE_CYCLE always places tool_use immediately before tool_result
      // (indices 3, 4) — correlate them the same way adapter-claude and
      // adapter-codex do (payload.id / payload.toolUseId), so the dummy
      // adapter stays a faithful template for T1.8's tool-call chip +
      // anchor-nav UI, not just its own K5/K7/K8 test fixture.
      if (type === "tool_use") payload.id = `dummy-tool-${n}`;
      if (type === "tool_result") payload.toolUseId = `dummy-tool-${n - 1}`;
      if (type === "thinking" && cfg.liveThinkingFrames && ctx.stream) {
        // Das Denk-Stueck laeuft als Frames, bevor der Block da ist — der Weg, auf dem
        // die PWA ihr "denkt" zeigt, ist genau dieser Frames-Kanal.
        const parts = frameParts(`dummy thinking #${n}`, "gedanklich");
        streamFrames(ctx, `dummy-${n}`, "thinking", parts);
        payload.text = parts.join("");
        if (cfg.blockLeadMs > 0) {
          const late = { ...payload };
          setTimeout(() => ctx.emit({ type, summary: `dummy ${type} #${n}`, payload: late, tokensEst: 10 + (n % 40), tokensSource: "estimated" }), cfg.blockLeadMs);
          return;
        }
      }
      if (type === "assistant" && cfg.liveFrames && ctx.stream) {
        // ADR-0083: erst die Frames (zweiter final), dann der Block mit demselben Text.
        const parts = frameParts(`dummy assistant #${n}`, "live");
        streamFrames(ctx, `dummy-${n}`, "assistant", parts);
        payload.text = parts.join("");
        if (cfg.blockLeadMs > 0) {
          // ADR-0083: Block spaeter als Frames — nur so ist die wachsende Blase beobachtbar.
          const late = { ...payload };
          setTimeout(() => ctx.emit({ type, summary: `dummy ${type} #${n}`, payload: late, tokensEst: 10 + (n % 40), tokensSource: "estimated" }), cfg.blockLeadMs);
          return;
        }
      }
      ctx.emit({
        type,
        summary: `dummy ${type} #${n}`,
        payload,
        tokensEst: 10 + (n % 40),
        tokensSource: "estimated",
      });
      // ADR-0155: ein mit `args.oneTurn` gestarteter Zug endet nach seinem ersten Ereignis —
      // der Einmal-Prozess, den der Hub-Weg erwartet (endet wie autoStopAfterEvents).
      const limit = handle.meta.oneTurn ? 1 : cfg.autoStopAfterEvents;
      if (limit > 0 && n >= limit) {
        stopGenerating(handle);
        ctx.emit({
          type: "system",
          summary: "dummy: auto-stop reached",
          payload: { emitted: n },
        });
        // BUG-0092: Das Zug-Ende melden wie echte Adapter (ADR-0013) —
        // sonst bleibt der persistierte Status "working" und die K7-Recovery
        // startet nach einem Hub-Crash eine neue Generation, obwohl der Zug
        // beendet war.
        ctx.turn?.("idle");
      }
    }, interval);
    timer.unref();
    handle.meta.timer = timer;
  }

  function stopGenerating(handle: DummyHandle): void {
    handle.meta.running = false;
    if (handle.meta.timer) clearInterval(handle.meta.timer);
    delete handle.meta.timer;
  }

  /** ADR-0155: die Wahl gilt für genau diesen Zug — nur gemeldet, nie gespeichert;
   * `null` ist die dauerhafte Wahl (beim Dummy: keine). Die ID bleibt im Payload ganz,
   * die Zusammenfassung bleibt unter der Ereignisgrenze. */
  function bookTurnModel(ctx: AdapterContext, model: string | null): void {
    ctx.emit({
      type: "system",
      summary: model === null ? "dummy: Zug mit der dauerhaften Wahl (kein Modell)" : `dummy: Zug mit der Einmalwahl ${model.slice(0, 80)}`,
      payload: { kind: "dummy.model", model, scope: "turn" },
    });
  }

  /** `SessionSpec.args` prüft der Adapter selbst: ein anderer Typ als eine Modell-ID ist
   * keine „keine Wahl“ und wird nicht still zu einer. */
  function turnModelOf(value: unknown): string | null {
    if (value === undefined) return null;
    if (typeof value !== "string") throw new Error("dummy: args.turnModel muss eine Modell-ID sein");
    return value;
  }

  /** PM117-1: ein Prompt mit FEHLER lässt genau diesen Zug scheitern — an beiden Wegen
   * (steer und start), damit der Fehlerfall ohne CLI-Stand-in darstellbar ist. */
  function failsTurn(text: string | undefined): boolean {
    return text?.includes("FEHLER") === true;
  }

  /** Der gescheiterte Zug wie bei einem CLI, dessen Zug mit einem Fehler endet: nichts
   * Erzeugtes mehr, ein Fehlerereignis, dann das Zugende (ADR-0013). Die Wahl des Zuges
   * war nur Meldung — nichts bleibt für den nächsten Zug zurück. */
  function failTurn(handle: DummyHandle, ctx: AdapterContext): void {
    stopGenerating(handle);
    ctx.emit(providerErrorEvent("dummy", "FEHLER im Prompt — der Zug ist absichtlich gescheitert (Testfall zu ADR-0155)"));
    ctx.turn?.("idle");
  }

  return adapter;
}

export const DUMMY_EVENT_TYPES = EVENT_TYPES;
