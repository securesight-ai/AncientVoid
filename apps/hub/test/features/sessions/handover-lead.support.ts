import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Ack, type Adapter, type AdapterContext, type LeadTarget } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../support/session-manager.ts";

/**
 * EPIC-P117 T117.13 (ADR-0155 §4): Gerüst für den manuellen Führungswechsel an der Übergabe.
 *
 * `haltbar` ist ein Adapter, dessen Bestätigung eines Prompts der Test offen hält — nach dem Vorbild
 * von `gatedAdapter()` (steer-wait-timeout.test.ts). Er meldet selbst keinen Zug: `working(id)` lässt
 * der Test einen Zug beginnen, `calm(id)` ihn beenden. Der Port ist ein Zähler — die fünf Stufen des
 * Wechsels sind T117.14. Dieses Gerüst kennt nur seine eigene Form des Ports; ob sie zur Produktions-
 * Schnittstelle passt, prüft der Typecheck, wenn das Gerüst sie `createSessionManager` reicht.
 */

export const LEAD_REQUEST_ID = "b47a6c52-3d1e-4f7a-9b30-5c8e2d41a7f3";
const LEAD_ACTOR = "tester";

/** Ein Port-Aufruf, wie ihn die Tests vergleichen: Quelle, Auftrag und Akteur. */
export interface LeadCall {
  sourceId: string;
  request: { requestId: string; target: LeadTarget; prompt: string };
  actor: string | undefined;
}

/** Der Auftrag an den Port, wie T117.13 ihn stellt: Auftrags-ID, Ziel und der (bearbeitete) Übergabetext. */
export interface LeadCounter {
  moveLead(sourceId: string, request: { requestId: string; target: LeadTarget; prompt: string }, actor?: string): Promise<void>;
}

const counterFor = (calls: LeadCall[], order: string[]): LeadCounter => ({
  async moveLead(sourceId, request, actor) {
    calls.push({ sourceId, request, actor });
    order.push("lead");
  },
});

async function waitFor(check: () => boolean, what: string, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * `unbound`: der Manager bekommt keinen Port — so wie ihn die Composition heute bindet, bis T117.14
 * die Umsetzung einsetzt. Sonst steht am Port der Zähler (`calls`, `order`).
 */
export async function leadSetup(options: { unbound?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-handover-lead-"));
  const db = new HubDatabase(":memory:");
  /** Reihenfolge der Aufrufe am Adapter und am Port — an ihr liest sich die Serialisierung ab. */
  const order: string[] = [];
  const stops: string[] = [];
  const calls: LeadCall[] = [];
  const ctxs = new Map<string, AdapterContext>();
  /** Offene Bestätigungen je Session — der älteste zuerst. */
  const gates = new Map<string, Array<(ack: Ack) => void>>();
  const adapter: Adapter = {
    id: "haltbar",
    version: "0.0.1",
    // promptlessStartIdle: ein Start ohne Prompt öffnet keinen Zug — die Quelle ist auftragslos ruhig.
    capabilities: () => ({ promptlessStartIdle: true, reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true, modelChoice: "start" }) }),
    async start(_spec, ctx) {
      ctxs.set(ctx.sessionId, ctx);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      ctxs.set(ctx.sessionId, ctx);
      if (input.kind !== "prompt") return { ok: true };
      order.push("prompt");
      return new Promise<Ack>((resolve) => {
        gates.set(ctx.sessionId, [...(gates.get(ctx.sessionId) ?? []), resolve]);
      });
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {
      stops.push("stop");
    },
  };
  const registry = new AdapterRegistry();
  registry.register("haltbar", () => adapter);
  const sessions = createSessionManager({
    db,
    events: new EventStore(dir),
    adapters: registry,
    workers: new ProcessRunner(),
    ...(options.unbound ? {} : { leadMove: counterFor(calls, order) }),
  });
  const status = (id: string) => sessions.get(id)?.status;
  const pending = (id: string) => gates.get(id)?.length ?? 0;
  /** Der Adapter nimmt den ältesten offenen Prompt der Session an. */
  const accept = (id: string) => gates.get(id)?.shift()?.({ ok: true });
  /** Ein Prompt ist beim Adapter und bleibt ohne Bestätigung hängen — die Zustellung ist offen. `ack` ist die noch offene Zustellung. */
  const hold = async (id: string, text: string) => {
    const ack = sessions.steer(id, { kind: "prompt", text }, LEAD_ACTOR);
    await waitFor(() => pending(id) > 0, "Prompt beim Adapter");
    return { ack };
  };
  const turn = async (id: string, state: "working" | "idle", settled: () => boolean, what: string) => {
    ctxs.get(id)!.turn!(state);
    await waitFor(settled, what);
  };
  return {
    dir,
    db,
    registry,
    sessions,
    order,
    stops,
    calls,
    accept,
    pending,
    hold,
    /** Ein Prompt wird zugestellt und vom Adapter angenommen; `ack` ist die Antwort des Hubs. */
    deliver: async (id: string, text: string): Promise<Ack> => {
      const { ack } = await hold(id, text);
      accept(id);
      return ack;
    },
    /** Eine ruhige Quelle ohne Auftrag — ohne Prompt gestartet, darum `idle`. */
    quiet: async () => (await sessions.create({ adapter: "haltbar", project: dir })).id,
    /** Eine Quelle, die gearbeitet hat und jetzt ruhig ist. */
    worked: async (prompt: string) => {
      const id = (await sessions.create({ adapter: "haltbar", project: dir, prompt })).id;
      await turn(id, "idle", () => status(id) !== "working", "Zugende");
      return id;
    },
    /** Der Zug der Session beginnt — der Adapter meldet ihn über `ctx.turn`. */
    working: (id: string) => turn(id, "working", () => status(id) === "working", "Zugbeginn"),
    /** Der Zug der Session endet; eine geparkte oder gestoppte Session bleibt in ihrem Status. */
    calm: (id: string) => turn(id, "idle", () => status(id) !== "working", "Zugende"),
    /** Die Session hat ihre Führung an `to` abgegeben (Schritt 4, ADR-0155 §4) — hier als Journal-Eintrag, bis T117.14 ihn schreibt. */
    moved: (id: string, to: string) =>
      sessions.recordHubEvents(id, [{ type: "system", summary: "Führung abgegeben", payload: { kind: "session.lead_moved", requestId: LEAD_REQUEST_ID, to } }]),
    /** Der manuelle Führungswechsel — `lead: true` mit Auftrags-ID, wie die Route ihn übergibt. */
    lead: (id: string, target: LeadTarget, prompt = "Hier weiterarbeiten") =>
      sessions.handover(id, { program: "lead", requestId: LEAD_REQUEST_ID, target, prompt }, LEAD_ACTOR),
    kinds: async (id: string) => (await sessions.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind).filter((kind): kind is string => kind !== undefined),
    done: async () => {
      for (const [id, open] of gates) {
        gates.set(id, []);
        for (const release of open) release({ ok: true });
      }
      await Promise.allSettled([...sessions.steerQueue.values()]);
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}

export type LeadRig = Awaited<ReturnType<typeof leadSetup>>;
