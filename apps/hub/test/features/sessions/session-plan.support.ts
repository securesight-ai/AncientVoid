import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, vi } from "vitest";
import { basicFeatures, planCounts, SESSION_CHECKPOINT, SESSION_PLAN_UPDATED, type Adapter, type AdapterContext, type EmittedEvent, type NormalizedEvent } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { createSessionManager } from "../../support/session-manager.ts";

/** Ein Hub mit einem Adapter, dessen Ereignisse der Test schreibt; `boot` startet ihn auf denselben Daten neu. */
export async function planSetup(cleanups: (() => Promise<void>)[], { rules = false, planReport = false, midTurn = false, planGuide = undefined as string | undefined } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "av-plan-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const contexts = new Map<string, AdapterContext>();
  const received: string[] = [];
  const adapter: Adapter = {
    id: "plan",
    version: "0.0.1",
    capabilities: () => ({ ...(midTurn ? { midTurnInput: true } : {}), reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures(planReport ? { planReport: true } : {}) }),
    start: async (spec, ctx) => {
      contexts.set(ctx.sessionId, ctx);
      received.push(spec.prompt ?? "");
      return { sessionId: ctx.sessionId };
    },
    steer: async (_handle, input, ctx) => {
      contexts.set(ctx.sessionId, ctx);
      if (input.kind === "prompt") received.push(input.text);
      return { ok: true };
    },
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const boot = () => {
    const registry = new AdapterRegistry();
    registry.register("plan", () => adapter);
    const db = new HubDatabase(join(dir, "hub.db"));
    const store = new EventStore(dir);
    const settings = new SettingsStore(db);
    const sessions = createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner(), sessionRules: { enabled: rules, settings, command: "hubctl", ...(planGuide ? { planGuide } : {}) } });
    let open = true;
    const close = async () => {
      if (!open) return;
      open = false;
      await sessions.shutdown();
      db.close();
    };
    cleanups.push(close);
    return { sessions, store, db, registry, close };
  };
  return { dir, received, boot, turn: (id: string, state: "working" | "idle") => void contexts.get(id)!.turn!(state), emit: (id: string, ...events: EmittedEvent[]) => events.forEach((e) => contexts.get(id)!.emit(e)) };
}

export type PlanHub = ReturnType<Awaited<ReturnType<typeof planSetup>>["boot"]>;

export const create = async (hub: PlanHub, project: string, prompt = "Los") =>
  (await hub.sessions.create({ adapter: "plan", project, prompt, workspaceMode: "direct", confirmSharedFolder: true })).id;

export const todowrite = (rows: [string, string][]): EmittedEvent => ({
  type: "tool_use", summary: "Plan", payload: { id: crypto.randomUUID(), name: "todowrite", input: { todos: rows.map(([content, status]) => ({ content, status })) } },
});

export const journal = async (hub: PlanHub, id: string, kind?: string): Promise<NormalizedEvent[]> => {
  const events = await hub.store.replay(id);
  return kind ? events.filter((e) => e.payload.kind === kind) : events;
};
export const planUpdates = (hub: PlanHub, id: string) => journal(hub, id, SESSION_PLAN_UPDATED);
export const checkpoints = (hub: PlanHub, id: string) => journal(hub, id, SESSION_CHECKPOINT);

export const shown = async (hub: PlanHub, id: string) => (await hub.sessions.planView(id)).plan?.tasks.map((t) => `${t.title}:${t.status}`) ?? null;
export const counts = async (hub: PlanHub, id: string) => planCounts((await hub.sessions.planView(id)).plan?.tasks ?? []);
/** Ereignisse laufen durch die Schreibkette des Hubs: warten, bis der Stand da ist. */
export const until = (hub: PlanHub, id: string, expected: string[]) => vi.waitFor(async () => expect(await shown(hub, id)).toEqual(expected));
