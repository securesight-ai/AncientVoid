import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Ack, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

/**
 * EPIC-P112 T112.45 (übernommen aus P101 T101.17): Charakterisierung Steuer-Serialisierung —
 * steerQueue, inFlightInputs, Timeout (Lücken aus T101.2).
 */

async function waitFor(check: () => boolean | Promise<boolean>, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor: Bedingung nicht erfüllt");
}

const kinds = async (sessions: SessionManager, id: string) =>
  (await sessions.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind).filter(Boolean);

describe("T112.45 Charakterisierung — Steuer-Serialisierung", () => {
  it("steerQueue: zwei parallele Steers einer Session laufen strikt nacheinander", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-steerq-"));
    const order: string[] = [];
    const gates: Array<() => void> = [];
    const adapter: Adapter = {
      id: "gated",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures({ followUp: true, interrupt: true }),
      }),
      async start(_s, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input) {
        if (input.kind !== "prompt") return { ok: true };
        order.push(`enter:${input.text}`);
        await new Promise<void>((resolve) => gates.push(resolve));
        order.push(`leave:${input.text}`);
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const registry = new AdapterRegistry();
    registry.register("gated", () => adapter);
    const sessions = createSessionManager({
                                          db: new HubDatabase(":memory:"),
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                        });
    try {
      const rec = await sessions.create({ adapter: "gated", project: dir });
      const a = sessions.steer(rec.id, { kind: "prompt", text: "eins" }, "jan", { inputId: "a" });
      await waitFor(() => order.includes("enter:eins"));
      const b = sessions.steer(rec.id, { kind: "prompt", text: "zwei" }, "jan", { inputId: "b" });
      await new Promise((r) => setTimeout(r, 40));
      expect(order).toEqual(["enter:eins"]);
      gates.shift()?.();
      await a;
      await waitFor(() => order.includes("enter:zwei"));
      expect(order).toEqual(["enter:eins", "leave:eins", "enter:zwei"]);
      gates.shift()?.();
      await b;
      expect(order).toEqual(["enter:eins", "leave:eins", "enter:zwei", "leave:zwei"]);
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("inFlightInputs + Timeout: sichtbares steer_timeout, dieselbe inputId nie zweimal, Late-Reject gibt frei", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-inflight-"));
    const steered: string[] = [];
    const gates: Array<(ack: Ack) => void> = [];
    const adapter: Adapter = {
      id: "hang",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures({ followUp: true, interrupt: true }),
      }),
      async start(_s, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input) {
        if (input.kind !== "prompt") return { ok: true };
        steered.push(input.text);
        return new Promise<Ack>((resolve) => gates.push(resolve));
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const registry = new AdapterRegistry();
    registry.register("hang", () => adapter);
    const sessions = createSessionManager({
                                          db: new HubDatabase(":memory:"),
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                          dailyCapUsd: null,
                                          reportingSinks: [],
                                          observability: {
      steerWaitMs: 60,
    },
                                        });
    try {
      const rec = await sessions.create({ adapter: "hang", project: dir });
      const first = await sessions.steer(rec.id, { kind: "prompt", text: "einmal" }, "phone", { inputId: "in-1" });
      expect(first.ok).toBe(false);
      expect(first.detail).toMatch(/steer timeout/);
      expect(await kinds(sessions, rec.id)).toContain("session.steer_timeout");

      const blocked = await sessions.steer(rec.id, { kind: "prompt", text: "einmal" }, "phone", { inputId: "in-1" });
      expect(blocked.ok).toBe(false);
      expect(blocked.detail).toMatch(/in flight/);
      expect(steered).toEqual(["einmal"]);

      gates.shift()?.({ ok: false, detail: "kaputt" });
      await waitFor(async () => {
        const retry = await sessions.steer(rec.id, { kind: "prompt", text: "einmal" }, "phone", { inputId: "in-1" });
        if (retry.detail?.includes("in flight")) return false;
        gates.shift()?.({ ok: true });
        return retry.ok === false && Boolean(retry.detail?.match(/steer timeout/));
      });
      expect(steered).toEqual(["einmal", "einmal"]);
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
