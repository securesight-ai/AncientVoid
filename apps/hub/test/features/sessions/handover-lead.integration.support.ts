import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { basicFeatures, type Ack, type Adapter, type AdapterContext, type LeadTarget, type SessionSpec } from "@ancientvoid/contracts";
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

export interface RigOptions {
  /** Ein Git-Projekt mit direktem Arbeitsort — die Checkout-Sperre wird messbar. */
  git?: boolean;
  /** Der Wechsel wartet an dieser Stelle, bis `release()` gerufen wird — ein zweites Gerät sendet nebenher. */
  holdAt?: { step: Step; phase: Phase };
}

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
        leadMoveSteps: async (step: Step, phase: Phase) => {
          if (options.holdAt?.step === step && options.holdAt.phase === phase && !held) {
            held = true;
            await new Promise<void>((resolve) => {
              release = resolve;
            });
          }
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
    starts: (id: string) => starts.get(id) ?? 0,
    stopped: (id: string) => stops.has(id),
    db: () => current!.db,
    lastSpec: (id: string) => lastSpec.get(id),
    delivered: (id: string) => delivered.get(id) ?? [],
    sessions: live,
    /** Eine ruhige Session ohne Auftrag — ohne Prompt gestartet, darum `idle`. */
    quiet: async (spec: Record<string, unknown> = {}) =>
      (await live().create({ adapter: "hell", project, ...(options.git ? { workspaceMode: "direct", confirmDirty: true } : {}), ...spec })).id,
    /** Der manuelle Führungswechsel, wie die Route ihn übergibt. */
    lead: (id: string, target: LeadTarget, prompt = "Hier weiterarbeiten", requestId = REQUEST_A) =>
      live().handover(id, { program: "lead", requestId, target, prompt }, ACTOR),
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
    done: async () => {
      if (current) await current.sessions.shutdown().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}

export type LeadRig = Awaited<ReturnType<typeof leadRig>>;
