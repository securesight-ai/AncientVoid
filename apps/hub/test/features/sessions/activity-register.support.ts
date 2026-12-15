import { basicFeatures, type Adapter } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

/** Persistent-worker-Adapter: meldet turn("idle"), sobald der Prompt „fertig" ist. */
export function persistentTurnAdapter(): Adapter {
  return {
    id: "persistent",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(spec, ctx) {
      ctx.turn?.("working");
      if (spec.prompt?.includes("SOFORT_FERTIG")) ctx.turn?.("idle");
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind === "prompt") {
        ctx.turn?.("working");
        if (!input.text.includes("LAUF_WEITER")) ctx.turn?.("idle");
      }
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** Adapter, der mitten im Zug steckenbleibt — optional mit einer offenen
 * Provider-Aktivität (BUG-0165: sie stirbt mit dem Worker beim Hub-Crash). */
export function openTurnAdapter(withActivity: boolean): Adapter {
  const run = (ctx: Parameters<Adapter["start"]>[1]) => {
    ctx.turn?.("working");
    if (withActivity) ctx.activity?.({ id: "sub:1", kind: "agent", state: "running", label: "Subagent läuft" });
  };
  return {
    id: withActivity ? "openturn-activity" : "openturn",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      run(ctx);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind === "prompt") run(ctx);
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** BUG-0209: ein Adapter, dessen Zug endet, während eine Provider-Aktivität offen ist
 * (ACP: ein Werkzeugaufruf bekommt nie sein terminales Update). */
export function endsWithOpenActivity(id: string, kind: "tool" | "agent", out: { ctx?: Parameters<Adapter["start"]>[1] } = {}): Adapter {
  return {
    id: "open-activity",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      out.ctx = ctx;
      ctx.turn?.("working");
      ctx.activity?.({ id, kind, state: "running", label: "hängt" });
      ctx.turn?.("idle");
      return { sessionId: ctx.sessionId };
    },
    async recover(sessionId) {
      return { sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** BUG-0220: Adapter, der denselben Running-Report wiederholt absetzt —
 * Herzschlag im Regelbetrieb oder ein verklemmter Provider-Prozess. */
export function heartbeatAdapter(id: string, repeats: number, out: { ctx?: Parameters<Adapter["start"]>[1] } = {}): Adapter {
  return {
    id: "heartbeat",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      out.ctx = ctx;
      ctx.turn?.("working");
      for (let i = 0; i < repeats; i++) ctx.activity?.({ id, kind: "tool", state: "running", label: `läuft (${i})` });
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

export async function waitFor(check: () => boolean | Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

export function setup(registry: AdapterRegistry, dir: string, store?: EventStore): { manager: SessionManager; db: HubDatabase; store: EventStore } {
  const db = new HubDatabase(":memory:");
  const es = store ?? new EventStore(dir);
  const manager = createSessionManager({ db: db, events: es, adapters: registry, workers: new ProcessRunner() });
  return { manager, db, store: es };
}

export const kinds = async (manager: SessionManager, id: string) =>
  (await manager.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind ?? "");

export const begins = async (manager: SessionManager, id: string, activityId: string) =>
  (await manager.tail(id, 0)).filter((e) => {
    const p = e.payload as { kind?: string; id?: string };
    return p.kind === "session.activity_begin" && p.id === activityId;
  }).length;
