import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type AdapterContext, type SteerInput } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import type { EngineHold } from "../../../src/features/sessions/application/engine-hold.ts";
import { createSessionManager } from "../../support/session-manager.ts";

/** EPIC-P15 T15.3: Pause und vorgemerkte Nachrichten. */
function fakeAdapter(nextTurn = false, midTurnInput = false) {
  const steered: SteerInput[] = [];
  const started: (string | undefined)[] = [];
  const ctxs = new Map<string, AdapterContext>();
  let refusePrompts = false;
  let hangPrompts = false;
  const adapter: Adapter = {
    id: "turny",
    version: "0.0.1",
    capabilities: () => ({
      ...(nextTurn ? { promptDelivery: "next-turn" as const } : {}),
      ...(midTurnInput ? { midTurnInput: true } : {}),
      reasoning: false,
      tools: false,
      cost: false,
      steer: true,
      usage: false,
      nativeDiscovery: "none",
      nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true }),
    }),
    async start(spec, ctx) {
      started.push(spec.prompt);
      ctxs.set(ctx.sessionId, ctx);
      return { sessionId: ctx.sessionId };
    },
    async steer(handle, input, ctx) {
      if (input.kind === "prompt" && hangPrompts) return new Promise<{ ok: boolean }>(() => {});
      // BUG-0114: eine Ablehnung heißt „nie angekommen" — solche Versuche werden nicht protokolliert.
      if (input.kind === "prompt" && refusePrompts) return { ok: false, detail: "gerade beschäftigt" };
      steered.push(input);
      if (input.kind === "prompt") ctx.turn?.("working");
      return { ok: true };
    },
    async recover(sessionId, _lastSeq, ctx) {
      ctxs.set(sessionId, ctx);
      await ctx.adoptWorker?.(); // no worker survived: the turn is over
      return { sessionId };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
  const registry = new AdapterRegistry();
  registry.register("turny", () => adapter);
  /** The provider finishes its turn. */
  const endTurn = (sessionId: string) => ctxs.get(sessionId)!.turn!("idle");
  return { steered, started, registry, endTurn, refuseNext: () => { refusePrompts = true; }, hangNext: () => { hangPrompts = true; } };
}

export async function waitFor(check: () => boolean | Promise<boolean>, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor: Bedingung nicht erfüllt");
}

export const setup = async (dbFile?: string, root?: string, nextTurn = false, steerWaitMs?: number, midTurnInput = false, engineHold?: EngineHold) => {
  const dir = root ?? (await mkdtemp(join(tmpdir(), "ancientvoid-queue-")));
  const { steered, started, registry, endTurn, refuseNext, hangNext } = fakeAdapter(nextTurn, midTurnInput);
  const db = new HubDatabase(dbFile ?? ":memory:");
  const sessions = createSessionManager({
                                        db: db,
                                        events: new EventStore(dir),
                                        adapters: registry,
                                        workers: new ProcessRunner(),
                                        dailyCapUsd: null,
                                        reportingSinks: [],
                                        ...(engineHold ? { engineHold } : {}),
                                        observability: steerWaitMs === undefined ? {} : { steerWaitMs },
                                      });
  return { dir, sessions, steered, started, endTurn, refuseNext, hangNext, db, registry, done: async () => { await sessions.shutdown(); if (!root) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
};

export const prompts = (steered: SteerInput[]) => steered.filter((s) => s.kind === "prompt").map((s) => (s as { text: string }).text);

export const kinds = async (sessions: SessionManager, id: string) =>
  (await sessions.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind).filter(Boolean);
