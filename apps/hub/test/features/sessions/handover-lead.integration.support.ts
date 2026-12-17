import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { basicFeatures, type Ack, type Adapter, type AdapterContext, type AdapterResume, type LeadTarget, type NormalizedEvent, type SessionSpec } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";

/**
 * EPIC-P117 T117.14 (ADR-0155 §4): Gerüst für den fünf stufigen Führungswechsel — echter Ablauf am
 * Manager, Absturz und Neustart auf derselben Datenbank und demselben EventStore.
 *
 * `hell` ist ein Adapter mit zählendem Start, nativer ID und einem Zug, den der Test offen hält und
 * beendet (`ctx.turn`). `kaputt` meldet beim Start einen Fehler; `fehlt` ist nie registriert.
 */

const execFileAsync = promisify(execFile);

export const REQUEST_A = "b47a6c52-3d1e-4f7a-9b30-5c8e2d41a7f3";
export const REQUEST_B = "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f";
const ACTOR = "tester";

/** Die dauerhaften Schritte des Wechsels — der Hook läuft vor und nach jedem. */
export type Step = "moving" | "target" | "disarmed" | "booked" | "launching" | "launched" | "arrived";
export type Phase = "before" | "after";
export const POINTS: readonly { step: Step; phase: Phase }[] = (["moving", "target", "disarmed", "booked", "launching", "launched", "arrived"] as const)
  .flatMap((step) => [{ step, phase: "before" as const }, { step, phase: "after" as const }]);

/** Der simulierte Absturz: der Hub wurde heruntergefahren, der Wechsel endet hier wie ein Prozess, der stirbt. */
export class HubCrash extends Error {
  constructor() {
    super("Hub abgestürzt");
    this.name = "HubCrash";
  }
}

export interface RigOptions {
  /** Ein Git-Projekt mit direktem Arbeitsort — die Checkout-Sperre wird messbar. */
  git?: boolean;
  crashAt?: { step: Step; phase: Phase };
  /** Vor dem Absturz — etwa das Ziel als fortsetzbar unterbrochen eintragen. */
  beforeCrash?: (targetId: string) => Promise<void>;
  /** Der Wechsel wartet an dieser Stelle, bis `release()` gerufen wird — ein zweites Gerät sendet nebenher. */
  holdAt?: { step: Step; phase: Phase };
  autoResume?: boolean;
  /** Der Adapter meldet natives Hub-Resume — die automatische Wiederaufnahme wäre möglich. */
  nativeResume?: boolean;
}

const NATIVE_RESUME: AdapterResume = { argv: ["test", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true };

async function until(check: () => boolean | Promise<boolean>, what: string, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export async function leadRig(options: RigOptions = {}) {
  const dir = await mkdtemp(join(tmpdir(), "av-lead-"));
  let project = dir;
  if (options.git) {
    project = join(dir, "repo");
    await mkdir(project);
    await execFileAsync("git", ["init", "-q", "-b", "main", project]);
    const git = (...args: string[]) => execFileAsync("git", ["-C", project, ...args]);
    await git("config", "user.email", "t@ancientvoid.local");
    await git("config", "user.name", "ancientvoid test");
    await writeFile(join(project, "a.txt"), "x\n");
    await git("add", "-A");
    await git("commit", "-q", "-m", "initial");
  }
  const dbFile = join(dir, "hub.db");
  const ctxs = new Map<string, AdapterContext>();
  const starts = new Map<string, number>();
  const lastSpec = new Map<string, SessionSpec>();
  const delivered = new Map<string, string[]>();
  const stops = new Set<string>();
  const ctxOf = (ctx: AdapterContext) => {
    ctxs.set(ctx.sessionId, ctx);
    starts.set(ctx.sessionId, (starts.get(ctx.sessionId) ?? 0) + 1);
  };
  const adapter: Adapter = {
    id: "hell",
    version: "0.0.1",
    capabilities: () => ({
      promptlessStartIdle: true, reasoning: false, tools: false, cost: false, steer: true, usage: false,
      nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true, modelChoice: "start" }),
      ...(options.nativeResume ? { resume: NATIVE_RESUME } : {}),
    }),
    async start(spec, ctx) {
      ctxOf(ctx);
      lastSpec.set(ctx.sessionId, spec);
      ctx.emit({ type: "system", summary: "native id", payload: { nativeSessionId: `native-${ctx.sessionId.slice(0, 8)}` } });
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind !== "prompt") return { ok: true };
      delivered.set(ctx.sessionId, [...(delivered.get(ctx.sessionId) ?? []), input.text]);
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop(_handle, ctx) {
      stops.add(ctx.sessionId);
    },
  };
  const registry = new AdapterRegistry();
  registry.register("hell", () => adapter);
  registry.register("kaputt", () => ({
    ...adapter,
    id: "kaputt",
    start: async (spec, ctx) => {
      ctxOf(ctx);
      throw new Error("Ziel-Start fehlgeschlagen");
    },
  }));

  let current: { db: HubDatabase; sessions: SessionManager } | undefined;
  let release: (() => void) | undefined;
  let held = false;
  const crash = async () => {
    await current!.sessions.shutdown({ keepWorkers: true });
    current!.db.close();
    current = undefined;
  };
  const boot = async (): Promise<SessionManager> => {
    const db = new HubDatabase(dbFile);
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      heartbeatIntervalMs: 60_000,
      leadMove: "internal",
      observability: {
        autoResumeInterrupted: options.autoResume ?? false,
        leadMoveSteps: async (step: Step, phase: Phase, move: { to: string | null }) => {
          if (options.holdAt?.step === step && options.holdAt.phase === phase && !held) {
            held = true;
            await new Promise<void>((resolve) => {
              release = resolve;
            });
          }
          if (options.crashAt?.step !== step || options.crashAt.phase !== phase) return;
          if (move.to && options.beforeCrash) await options.beforeCrash(move.to);
          await crash();
          throw new HubCrash();
        },
      },
    });
    current = { db, sessions };
    await sessions.recoverAll();
    return sessions;
  };
  await boot();
  const live = () => current!.sessions;
  return {
    dir,
    project,
    registry,
    dbFile,
    starts: (id: string) => starts.get(id) ?? 0,
    stopped: (id: string) => stops.has(id),
    db: () => current!.db,
    lastSpec: (id: string) => lastSpec.get(id),
    delivered: (id: string) => delivered.get(id) ?? [],
    restart: boot,
    crash,
    sessions: live,
    /** Eine ruhige Session ohne Auftrag — ohne Prompt gestartet, darum `idle`. */
    quiet: async (spec: Record<string, unknown> = {}) =>
      (await live().create({ adapter: "hell", project, ...(options.git ? { workspaceMode: "direct", confirmDirty: true } : {}), ...spec })).id,
    /** Der manuelle Führungswechsel, wie die Route ihn übergibt. */
    lead: (id: string, target: LeadTarget, prompt = "Hier weiterarbeiten", requestId = REQUEST_A) =>
      live().handover(id, { program: "lead", requestId, target, prompt }, ACTOR),
    reclaim: (id: string) => live().handover(id, { program: "reclaim" }, ACTOR),
    /** Ein Prompt — `ok` heißt: diese Session darf Prompts annehmen. */
    prompt: (id: string, text = "weiter", who = ACTOR): Promise<Ack> => live().steer(id, { kind: "prompt", text }, who),
    resume: (id: string): Promise<Ack> => live().steer(id, { kind: "resume" }, ACTOR),
    events: (id: string) => live().tail(id, 0),
    kinds: async (id: string) => (await live().tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind).filter((kind): kind is string => kind !== undefined),
    /** Der Zug der Session endet; eine geparkte oder gestoppte Session bleibt in ihrem Status. */
    calm: async (id: string) => {
      ctxs.get(id)!.turn!("idle");
      await until(() => live().get(id)?.status !== "working", "Zugende");
    },
    hold: () => until(() => release !== undefined, "Wechsel hält"),
    release: () => release?.(),
    /** Das Ziel steht `interrupted` und darf automatisch fortgesetzt werden — wie nach einem Worker-Exit. */
    interruptible: async (id: string) => {
      const session = live().openStopped(id)!;
      await live().setStatus(session, "interrupted");
      await live().recordHubEvents(id, [
        { type: "system", summary: "session.interrupted: worker_exit", payload: { kind: "session.interrupted", reason: "worker_exit", since: new Date().toISOString(), lastTurnId: null, autoResumeEligible: true } },
        { type: "system", summary: "Zug unterbrochen", payload: { kind: "session.turn_end", code: null, reason: "interrupted" } },
      ]);
    },
    /** Eine Unterbrechung, ein Auto-Resume-Versuch und sein Ergebnis brauchen ihren 250-ms-Timer. */
    settle: () => new Promise((resolve) => setTimeout(resolve, 500)),
    last: (events: NormalizedEvent[], kind: string) => events.findLast((e) => (e.payload as { kind?: string }).kind === kind),
    done: async () => {
      if (current) await current.sessions.shutdown().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}

export type LeadRig = Awaited<ReturnType<typeof leadRig>>;
