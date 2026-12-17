import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Ack, type Adapter, type AdapterContext, type SteerInput } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { hubApprovals } from "../../../../../apps/hub/test/support/approvals-hub.ts";

/**
 * EPIC-P112 T112.45 (übernommen aus P101 T101.17): Charakterisierung Warteschlange und Freigabe-Fluss
 * (Budget-Top-Up, Tool-Permission; Lücken aus T101.2).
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

describe("T112.45 Charakterisierung — Warteschlange", () => {
  it("Vormerken hält zurück bis Zugende und sendet streng seriell", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-queue-"));
    const steered: SteerInput[] = [];
    const ctxs = new Map<string, AdapterContext>();
    const adapter: Adapter = {
      id: "turny",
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
        ctxs.set(ctx.sessionId, ctx);
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input, ctx) {
        steered.push(input);
        if (input.kind === "prompt") ctx.turn?.("working");
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const registry = new AdapterRegistry();
    registry.register("turny", () => adapter);
    const sessions = createSessionManager({
                                          db: new HubDatabase(":memory:"),
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                        });
    try {
      const rec = await sessions.create({ adapter: "turny", project: dir });
      expect(sessions.get(rec.id)?.status).toBe("working");
      expect(await sessions.steer(rec.id, { kind: "prompt", text: "eins" }, "jan", { queue: true })).toEqual({ ok: true, detail: "queued" });
      expect(await sessions.steer(rec.id, { kind: "prompt", text: "zwei" }, "jan", { queue: true })).toEqual({ ok: true, detail: "queued" });
      expect(sessions.queued(rec.id).map((q) => q.text)).toEqual(["eins", "zwei"]);
      expect(steered.filter((s) => s.kind === "prompt")).toHaveLength(0);

      ctxs.get(rec.id)!.turn!("idle");
      await waitFor(() => steered.filter((s) => s.kind === "prompt").length === 1);
      expect(steered.filter((s) => s.kind === "prompt").map((s) => (s as { text: string }).text)).toEqual(["eins"]);
      await new Promise((r) => setTimeout(r, 80));
      expect(steered.filter((s) => s.kind === "prompt")).toHaveLength(1);

      ctxs.get(rec.id)!.turn!("idle");
      await waitFor(() => steered.filter((s) => s.kind === "prompt").length === 2);
      expect(steered.filter((s) => s.kind === "prompt").map((s) => (s as { text: string }).text)).toEqual(["eins", "zwei"]);
      // BUG-0379: der Eintrag verlässt die Reihe erst, nachdem der Adapter angenommen hat.
      await waitFor(() => sessions.queued(rec.id).length === 0);
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("T112.45 Charakterisierung — Freigabe-Fluss", () => {
  it("Budget-Top-Up: pending → decide → applyApprovedBudgetTopUp + Audit im Tail", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-budget-"));
    const adapter: Adapter = {
      id: "rec",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures(),
      }),
      async start(_s, ctx) {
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
    const registry = new AdapterRegistry();
    registry.register("rec", () => adapter);
    const db = new HubDatabase(":memory:");
    const { approvals } = hubApprovals(db);
    const sessions = createSessionManager({
                                          db: db,
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                          heartbeatIntervalMs: 60_000,
                                          approvals: approvals,
                                        });
    try {
      const rec = await sessions.create({ adapter: "rec", project: dir, budgetUsd: 1 });
      const pending = await sessions.requestBudgetTopUp(rec.id, 5, "mehr Luft", "jan");
      expect(pending.ok).toBe(false);
      expect(pending.approvalId).toBeTruthy();
      expect(await kinds(sessions, rec.id)).toContain("session.budget_topup_pending_approval");

      expect(approvals.decide(pending.approvalId!, "approve", "raw-token", "pixel", "mehr Luft").ok).toBe(true);
      await sessions.recordApprovalDecision(rec.id, pending.approvalId!, "budget.increase", "approved", "pixel");
      expect((await sessions.applyApprovedBudgetTopUp(pending.approvalId!, "pixel")).ok).toBe(true);
      expect(sessions.get(rec.id)?.budgetUsd).toBe(5);
      expect(await kinds(sessions, rec.id)).toEqual(expect.arrayContaining(["session.approval_decided"]));
      expect(await sessions.applyApprovedBudgetTopUp(pending.approvalId!, "pixel")).toEqual({
        ok: false,
        detail: expect.stringMatching(/already/),
      });
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Tool-Freigabe: awaitToolPermission (Adapter) + pollToolPermission bis zur Entscheidung", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-tool-"));
    let permission: Ack | undefined;
    const adapter: Adapter = {
      id: "asky",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: true,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures(),
      }),
      async start(_s, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input, ctx) {
        if (input.kind !== "prompt") return { ok: true };
        const answer = await ctx.requestToolPermission!({ toolName: "Bash", input: { command: "ls" }, toolUseId: "t1" });
        permission = { ok: answer.behavior === "allow", detail: answer.behavior };
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const registry = new AdapterRegistry();
    registry.register("asky", () => adapter);
    const db = new HubDatabase(":memory:");
    const { approvals } = hubApprovals(db);
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      toolPermissions: { approvals, timeoutMs: 60_000 },
    });
    try {
      const rec = await sessions.create({ adapter: "asky", project: dir });
      const steerP = sessions.steer(rec.id, { kind: "prompt", text: "darf ich?" }, "jan");
      await waitFor(() => sessions.get(rec.id)?.status === "waiting_approval");
      const pending = approvals.list("pending");
      expect(pending.length).toBeGreaterThanOrEqual(1);
      const id = pending[0]!.id;
      expect(await sessions.pollToolPermission(rec.id, id)).toMatchObject({ state: "pending", id });
      expect(approvals.decide(id, "approve", "raw-token", "pixel").ok).toBe(true);
      await waitFor(async () => (await sessions.pollToolPermission(rec.id, id))?.state === "answered");
      await steerP;
      expect(permission).toEqual({ ok: true, detail: "allow" });
      expect(sessions.get(rec.id)?.status).toBe("working");
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
