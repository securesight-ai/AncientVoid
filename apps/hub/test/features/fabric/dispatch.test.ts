import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricProjectIntent } from "@ancientvoid/contracts";
import type { FabricDispatchRequest, FabricDispatchStart, FabricDispatcher, FabricRunProbe } from "../../../src/features/fabric/application/dispatch.ts";
import type { FabricCreateGate } from "../../../src/features/fabric/application/ports.ts";
import { FabricService } from "../../../src/features/fabric/application/service.ts";
import { taskMetricsFrom } from "../../../src/features/fabric/domain/metrics.ts";
import { FabricControlFileStore } from "../../../src/features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";

/** EPIC-P96 T96.14 S5: Dispatch mit Lease, Child-Grant, Budget und Absturzheilung — gegen einen Fake-Dispatcher. */
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const hash = { digest: (v: unknown) => `sha256:${createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex")}` as `sha256:${string}` };
const budget = { maxActiveAgents: 2, maxRepairAttempts: 3, maxReplans: 1, maxRuntimeMinutes: 60, completionReserveMinutes: 10 };
const at = "2026-12-21T10:00:00.000Z";
const later = "2026-12-21T10:05:00.000Z";

const intent = (extra: object = {}) =>
  FabricProjectIntent.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    rootIntent: "Auth-App",
    requirements: ["REQ-AUTH-001"],
    target: { project: "/srv/demo", targetRef: "main" },
    budget,
    acceptanceProfile: "default-e2e",
    ...extra,
  });

class FakeDispatcher implements FabricDispatcher {
  calls: FabricDispatchRequest[] = [];
  isBusy = false;
  next: FabricDispatchStart | (() => never) = { ok: true, sessionId: "session-1" };
  stopped: string[] = [];
  busy(): boolean {
    return this.isBusy;
  }
  async stop(sessionId: string): Promise<void> {
    this.stopped.push(sessionId);
  }
  async start(request: FabricDispatchRequest): Promise<FabricDispatchStart> {
    this.calls.push(request);
    if (typeof this.next === "function") return this.next();
    return this.next;
  }
}

class FakeProbe implements FabricRunProbe {
  results = new Map<string, ReturnType<FabricRunProbe["outcome"]>>();
  cost: number | null = null;
  outcome(sessionId: string) {
    return this.results.get(sessionId) ?? "open";
  }
  usage() {
    return { costUsd: this.cost, tokensEst: null };
  }
}

function make(dir = mkdtempSync(join(tmpdir(), "fabric-dispatch-"))) {
  dirs.push(dir);
  const gate: FabricCreateGate = { enabled: () => true, policyRef: () => "fabric-v1", tickSeconds: () => 5, resolveTarget: async () => ({ ok: true, repo: "/srv/demo", baseSha: "a".repeat(40) }) };
  const control = new FabricControlFileStore(dir);
  const service = new FabricService(new FabricProjectStore(dir), { control, hash, createGate: gate });
  const dispatcher = new FakeDispatcher();
  const probe = new FakeProbe();
  service.setDispatcher(dispatcher);
  service.setRunProbe(probe);
  return { service, dispatcher, dir, control, probe };
}
const twoTasks = () => {
  const f = { blueprint: "backend", objective: "x", requirements: ["REQ-AUTH-001"], ownership: { write: ["src/**"] }, deliverables: ["i"], verification: { required: ["u"] }, budget: { ...budget, completionReserveMinutes: 0 } };
  return {
    requirements: ["REQ-AUTH-001", "REQ-API-001"],
    plan: {
      factories: [{ id: "factory-a", ...f }, { id: "factory-b", ...f, requirements: ["REQ-API-001"] }],
      tasks: [
        { id: "task-a", factoryId: "factory-a", objective: "a", requirements: ["REQ-AUTH-001"] },
        { id: "task-b", factoryId: "factory-b", objective: "b", requirements: ["REQ-API-001"], dependsOn: ["task-a"] },
      ],
    },
  };
};
const created = async (s: FabricService, extra: object = {}) => {
  const r = await s.create({ intent: intent(extra), idempotencyKey: "key-000001", at });
  if (!r.ok) throw new Error(`create: ${r.reason}`);
  return r.view.projectId;
};

describe("Dispatch", () => {
  it("startet den bereiten Task mit Lease, Child-Grant und Budget; Grant ohne Merge-Recht", async () => {
    const { service, dispatcher } = make();
    const id = await created(service);
    const cycle = await service.runCycle(at);
    expect(cycle.started).toBe(1);
    expect(dispatcher.calls).toHaveLength(1);
    const call = dispatcher.calls[0]!;
    expect(call).toMatchObject({ projectId: id, repo: "/srv/demo", attempt: 1 });
    const { admission } = service.runtimeOf(id)!;
    const grant = admission.child(call.grantId)!;
    expect(grant.capabilities).not.toContain("integration.merge");
    expect(admission.ledger.reservation(call.grantId)).toBeDefined();
    const record = new FabricProjectStore(service.root).load(id)!;
    expect(record.tasks[0]).toMatchObject({ status: "running", lastFencingToken: call.fencingToken });
    expect(record.outbox.find((e) => e.kind === "task.dispatch")!.dispatchedAt).not.toBeNull();
  });

  it("zweiter Zyklus startet nichts doppelt; Abhängige Tasks warten auf ihre Vorgänger", async () => {
    const { service, dispatcher } = make();
    await created(service, twoTasks());
    await service.runCycle(at);
    await service.runCycle(later);
    expect(dispatcher.calls.map((c) => c.task.id)).toEqual(["task-a"]);
  });

  it("belegt ein Repo (Dark: ein offener Lauf je Projekt), wartet der Dispatch ohne Lease zu verbrauchen", async () => {
    const { service, dispatcher } = make();
    const id = await created(service);
    dispatcher.isBusy = true;
    expect((await service.runCycle(at)).started).toBe(0);
    expect(new FabricProjectStore(service.root).load(id)!.leases).toEqual([]);
    dispatcher.isBusy = false;
    expect((await service.runCycle(later)).started).toBe(1);
  });

  it("scheitert der Start: Lease und Grant zurück, Task wieder bereit, Budget frei, Ereignis steht in der Messspur", async () => {
    const { service, dispatcher, control } = make();
    const id = await created(service);
    dispatcher.next = { ok: false, retry: true, code: "quota", reason: "Kontingent" };
    expect((await service.runCycle(at)).started).toBe(0);
    const record = new FabricProjectStore(service.root).load(id)!;
    expect(record.tasks[0]!.status).toBe("ready");
    expect(record.leases.every((l) => l.revokedAt !== null)).toBe(true);
    expect(service.runtimeOf(id)!.admission.ledger.reservations()).toEqual([]);
    expect(control.metrics(id).map((e) => e.type)).toEqual(["task.dispatch_failed"]);
    // nächster Versuch klappt, ein neuer Fencing-Token
    dispatcher.next = { ok: true, sessionId: "session-2" };
    expect((await service.runCycle(later)).started).toBe(1);
    expect(dispatcher.calls[1]!.fencingToken).toBeGreaterThan(dispatcher.calls[0]!.fencingToken);
  });

  it("wirft der Dispatcher, bleibt der Zyklus heil", async () => {
    const { service, dispatcher } = make();
    await created(service);
    dispatcher.next = () => {
      throw new Error("kaputt");
    };
    await expect(service.runCycle(at)).resolves.toMatchObject({ started: 0 });
  });

  it("Absturz zwischen Start und Vermerk: der nächste Zyklus startet nicht noch einmal", async () => {
    const { service, dispatcher, dir, control } = make();
    const id = await created(service);
    await service.runCycle(at);
    // Vermerk im Record zurückdrehen, Steuerjournal behält die Session (Absturz nach dem Journal).
    const store = new FabricProjectStore(dir);
    const record = store.load(id)!;
    record.outbox.forEach((e) => { e.dispatchedAt = null; });
    store.put(record);
    const restarted = make(dir);
    expect(Object.keys(control.load(id).dispatches)).toHaveLength(1);
    await restarted.service.runCycle(later);
    expect(restarted.dispatcher.calls).toHaveLength(0);
    expect(dispatcher.calls).toHaveLength(1);
    expect(new FabricProjectStore(dir).load(id)!.outbox.find((e) => e.kind === "task.dispatch")!.dispatchedAt).not.toBeNull();
  });

  it("Not-Aus, Pause und Cancel starten nichts", async () => {
    const { service, dispatcher } = make();
    const id = await created(service);
    service.stop(id, at);
    expect((await service.runCycle(at)).started).toBe(0);
    service.resume(id, at);
    service.cancel(id, at);
    expect((await service.runCycle(later)).started).toBe(0);
    expect(dispatcher.calls).toEqual([]);
  });

  it("Messspur: Dispatch-Ereignis trägt Session, Grant und Token; Kennzahlen bleiben null, wo nichts gemeldet wurde", async () => {
    const { service, control } = make();
    const id = await created(service);
    await service.runCycle(at);
    const events = control.metrics(id);
    expect(events).toEqual([expect.objectContaining({ type: "task.dispatched", taskId: "task-main", attempt: 1, sessionId: "session-1" })]);
    const [m] = taskMetricsFrom([{ type: "task.ready", at, taskId: "task-main" }, ...events, { type: "task.ended", at: later, taskId: "task-main", attempt: 1, sessionId: "session-1", outcome: "verified", costUsd: null, tokensIn: null, tokensOut: null, tokensEst: null, repairs: null, blockerCode: null }]);
    expect(m).toMatchObject({ attempts: 1, queueMs: 0, runMs: 300_000, outcome: "verified", costUsd: null, tokensIn: null });
  });
});

describe("Cancel (S8)", () => {
  it("widerruft Root- und Child-Grant, gibt das Budget frei und stoppt den offenen Lauf — auch nach Neustart nur einmal", async () => {
    const { service, dispatcher, control, dir } = make();
    const id = await created(service);
    await service.runCycle(at);
    const grantId = dispatcher.calls[0]!.grantId;
    expect(service.cancel(id, later).ok).toBe(true);
    await Promise.resolve();
    expect(dispatcher.stopped).toEqual(["session-1"]);
    const { admission } = service.runtimeOf(id)!;
    expect(admission.rootGrant().revokedAt).not.toBeNull();
    expect(admission.child(grantId)!.revokedAt).not.toBeNull();
    expect(Object.values(control.load(id).dispatches).every((d) => d.settledAt !== undefined)).toBe(true);
    const again = make(dir);
    again.service.cancel(id, later);
    expect(again.dispatcher.stopped).toEqual([]);
    expect(dispatcher.calls).toHaveLength(1);
  });

  it("ein werfender Stop verhindert den Cancel nicht", async () => {
    const { service, dispatcher } = make();
    dispatcher.stop = async () => {
      throw new Error("boom");
    };
    const id = await created(service);
    await service.runCycle(at);
    expect(service.cancel(id, later).ok).toBe(true);
  });
});

describe("Ergebnis zurück (S6)", () => {
  it("offener Lauf: Lease wird erneuert, nichts endet", async () => {
    const { service, dir } = make();
    const id = await created(service);
    await service.runCycle(at);
    const before = new FabricProjectStore(dir).load(id)!.leases[0]!.expiresAt;
    const cycle = await service.runCycle("2026-12-21T10:30:00.000Z");
    expect(cycle.settled).toBe(0);
    expect(new FabricProjectStore(dir).load(id)!.leases[0]!.expiresAt > before).toBe(true);
    expect(service.view(id)!.phase).toBe("executing");
  });

  it("gemergt: Task succeeded, Projekt completed, Grant frei, Kosten aus dem Provider, Ende steht in der Messspur", async () => {
    const { service, dispatcher, probe, control, dir } = make();
    const id = await created(service);
    await service.runCycle(at);
    probe.results.set("session-1", { result: "merged", prUrl: "https://example.test/pr/1" });
    probe.cost = 1.25;
    const cycle = await service.runCycle(later);
    expect(cycle.settled).toBe(1);
    const record = new FabricProjectStore(dir).load(id)!;
    expect(record.tasks[0]!.status).toBe("succeeded");
    expect(record.phase).toBe("completed");
    expect(service.runtimeOf(id)!.admission.ledger.reservations()).toEqual([]);
    const ended = control.metrics(id).find((e) => e.type === "task.ended");
    expect(ended).toMatchObject({ outcome: "verified", costUsd: 1.25, tokensIn: null, tokensEst: null, attempt: 1 });
    // erledigt: kein zweiter Start, kein zweites Ende
    await service.runCycle("2026-12-21T11:00:00.000Z");
    expect(dispatcher.calls).toHaveLength(1);
    expect(control.metrics(id).filter((e) => e.type === "task.ended")).toHaveLength(1);
  });

  it("blockiert: Task failed, Projekt blocked mit Gate als Blockercode; keine Wiederholung auf eigene Faust", async () => {
    const { service, dispatcher, probe, control } = make();
    const id = await created(service);
    await service.runCycle(at);
    probe.results.set("session-1", { result: "blocked", gate: "ci", reason: "CI rot" });
    await service.runCycle(later);
    expect(service.view(id)!.phase).toBe("blocked");
    expect(control.metrics(id).find((e) => e.type === "task.ended")).toMatchObject({ outcome: "blocked", blockerCode: "ci" });
    await service.runCycle("2026-12-21T11:00:00.000Z");
    expect(dispatcher.calls).toHaveLength(1);
  });

  it("Folgetask startet erst, wenn sein Vorgänger gemergt ist", async () => {
    const { service, dispatcher, probe } = make();
    await created(service, twoTasks());
    await service.runCycle(at);
    expect(dispatcher.calls.map((c) => c.task.id)).toEqual(["task-a"]);
    probe.results.set("session-1", { result: "merged", prUrl: "https://example.test/pr/1" });
    dispatcher.next = { ok: true, sessionId: "session-2" };
    await service.runCycle(later);
    expect(dispatcher.calls.map((c) => c.task.id)).toEqual(["task-a", "task-b"]);
  });

  it("unbekannter Lauf (null): nichts wird geraten, die Lease läuft später ab", async () => {
    const { service, probe } = make();
    const id = await created(service);
    await service.runCycle(at);
    probe.results.set("session-1", null);
    expect((await service.runCycle(later)).settled).toBe(0);
    expect(service.view(id)!.phase).toBe("executing");
  });
});

describe("Startvertrag (S5b)", () => {
  it("contractFor liefert den Vertrag nur für einen Task mit aktiver Lease", async () => {
    const { service } = make();
    const id = await created(service);
    const { fabricTarget } = await import("../../../src/features/fabric/domain/contract-text.ts");
    const target = fabricTarget(id, "task-main");
    expect(service.contractFor(target)).toBeNull();
    await service.runCycle(at);
    const text = service.contractFor(target)!;
    expect(text).toContain("## Aufgaben");
    expect(text).toContain("- [ ] **task-main**");
    expect(text).toContain("## Akzeptanzkriterien");
    expect(text).not.toMatch(/Menschliches Go|Planungsentwurf/);
    expect(service.contractFor("EPIC-P96")).toBeNull();
    expect(service.contractFor("FAB-00000000000000000000-task-main")).toBeNull();
    service.stop(id, later);
    expect(service.contractFor(target)).toBeNull();
  });
});

describe("Messspur-Rollup (S6m)", () => {
  it("Rollup über Tasks; unbekannte Summen bleiben null, nie 0; Route unbekannt → null", async () => {
    const { service, probe, dispatcher } = make();
    expect(service.metrics("project-unbekannt")).toBeNull();
    const id = await created(service);
    await service.runCycle(at);
    probe.results.set("session-1", { result: "merged" } as never);
    await service.runCycle(later);
    const m = service.metrics(id)!;
    expect(dispatcher.calls).toHaveLength(1);
    expect(m.totals).toMatchObject({ tasks: 1, attempts: 1, verified: 1, costUsd: null, tokensEst: null, humanInterventions: 0 });
    expect(m.totals.runMs).toBe(300_000);
  });
});

describe("Echte Kennzahlen in der Ansicht (T96.17)", () => {
  it("Budgetzeile zeigt den Rest, Eingriffe und Laufzeit kommen aus der Messspur", async () => {
    const { service, probe } = make();
    const id = await created(service);
    expect(service.view(id)!.completion).toMatchObject({ humanInterventions: 0, estimatedCostMinutes: null });
    await service.runCycle(at);
    const during = service.view(id)!;
    expect(during.budget.remainingSpendable!.maxActiveAgents).toBeLessThan(during.budget.root.maxActiveAgents);
    expect(during.budget.activeReservations).toBe(1);
    service.stop(id, at);
    service.resume(id, at);
    probe.results.set("session-1", { result: "merged" } as never);
    await service.runCycle(later);
    const done = service.view(id)!;
    expect(done.completion).toMatchObject({ humanInterventions: 2, estimatedCostMinutes: 5 });
  });
});
