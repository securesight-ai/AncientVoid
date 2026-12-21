import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricProjectIntent } from "@ancientvoid/contracts";
import type { FabricDispatchRequest, FabricDispatcher, FabricRunProbe } from "../../../src/features/fabric/application/dispatch.ts";
import type { FabricCreateGate } from "../../../src/features/fabric/application/ports.ts";
import { FabricService } from "../../../src/features/fabric/application/service.ts";
import { FabricControlFileStore } from "../../../src/features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";

/**
 * EPIC-P96 T96.14 S10: die Laufzeit-Qualifikation über den echten Weg — Anlegen per `create` (kein `put`), Tick,
 * Dispatch, Ergebnis, Abschluss bzw. Cancel — gegen die echte Git-SHA dieses Checkouts und mit Messspur.
 */
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const hash = { digest: (v: unknown) => `sha256:${createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex")}` as `sha256:${string}` };
const budget = { maxActiveAgents: 2, maxRepairAttempts: 3, maxReplans: 1, maxRuntimeMinutes: 60, completionReserveMinutes: 0 };
const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
const t = (m: number) => new Date(Date.parse("2026-12-21T10:00:00.000Z") + m * 60_000).toISOString();

class Runner implements FabricDispatcher {
  calls: FabricDispatchRequest[] = [];
  stopped: string[] = [];
  busy() {
    return false;
  }
  async start(req: FabricDispatchRequest) {
    this.calls.push(req);
    return { ok: true as const, sessionId: `session-${this.calls.length}` };
  }
  async stop(id: string) {
    this.stopped.push(id);
  }
}

function world() {
  const dir = mkdtempSync(join(tmpdir(), "fabric-rq-"));
  dirs.push(dir);
  const gate: FabricCreateGate = { enabled: () => true, policyRef: () => "fabric-v1", tickSeconds: () => 5, resolveTarget: async () => ({ ok: true, repo: "/srv/demo", baseSha: sha }) };
  const service = new FabricService(new FabricProjectStore(dir), { control: new FabricControlFileStore(dir), hash, createGate: gate });
  const runner = new Runner();
  const results = new Map<string, "open" | { result: "merged" }>();
  const probe: FabricRunProbe = { outcome: (id) => (results.get(id) ?? "open") as never, usage: () => ({ costUsd: null, tokensEst: null }) };
  service.setDispatcher(runner);
  service.setRunProbe(probe);
  return { service, runner, results };
}

const f = { blueprint: "backend", objective: "x", requirements: ["REQ-A-001"], ownership: { write: ["src/**"] }, deliverables: ["i"], verification: { required: ["u"] }, budget };
const intent = FabricProjectIntent.parse({
  schemaVersion: FABRIC_SCHEMA_VERSION,
  rootIntent: "Zwei Pakete",
  requirements: ["REQ-A-001", "REQ-B-001"],
  target: { project: "/srv/demo", targetRef: "main" },
  budget,
  acceptanceProfile: "default-e2e",
  plan: {
    factories: [{ id: "factory-a", ...f }, { id: "factory-b", ...f, requirements: ["REQ-B-001"] }],
    tasks: [
      { id: "task-a", factoryId: "factory-a", objective: "a", requirements: ["REQ-A-001"] },
      { id: "task-b", factoryId: "factory-b", objective: "b", requirements: ["REQ-B-001"], dependsOn: ["task-a"] },
    ],
  },
});

describe("Laufzeit-Qualifikation (T96.14 S10)", () => {
  it("API-Anlegen → seriell zwei Tasks über den Dark-Hafen → completed, mit echter Basis-SHA und Messspur", async () => {
    const { service, runner, results } = world();
    const created = await service.create({ intent, idempotencyKey: "key-qual-0001", at: t(0) });
    if (!created.ok) throw new Error(created.reason);
    const id = created.view.projectId;
    expect(new FabricProjectStore(service.root).load(id)!.project.target.baseSha).toBe(sha);

    await service.runCycle(t(1));
    expect(runner.calls.map((c) => c.task.id)).toEqual(["task-a"]);
    results.set("session-1", { result: "merged" });
    await service.runCycle(t(6));
    await service.runCycle(t(7));
    expect(runner.calls.map((c) => c.task.id)).toEqual(["task-a", "task-b"]);
    results.set("session-2", { result: "merged" });
    await service.runCycle(t(12));

    expect(service.view(id)!.phase).toBe("completed");
    const m = service.metrics(id)!;
    expect(m.totals).toMatchObject({ tasks: 2, verified: 2, attempts: 2, humanInterventions: 0, costUsd: null, tokensEst: null });
    expect(m.totals.runMs).toBeGreaterThan(0);
  });

  it("Cancel mitten im Lauf: Grants widerrufen, Lauf gestoppt, nichts startet mehr", async () => {
    const { service, runner } = world();
    const created = await service.create({ intent, idempotencyKey: "key-qual-0002", at: t(0) });
    if (!created.ok) throw new Error(created.reason);
    const id = created.view.projectId;
    await service.runCycle(t(1));
    expect(service.cancel(id, t(2)).ok).toBe(true);
    await Promise.resolve();
    await service.runCycle(t(8));
    expect(runner.stopped).toEqual(["session-1"]);
    expect(runner.calls).toHaveLength(1);
    expect(service.view(id)!.phase).toBe("cancelled");
    expect(service.runtimeOf(id)!.admission.rootGrant().revokedAt).not.toBeNull();
  });

  it("derselbe Idempotency-Key legt kein zweites Projekt an", async () => {
    const { service } = world();
    const a = await service.create({ intent, idempotencyKey: "key-qual-0003", at: t(0) });
    const b = await service.create({ intent, idempotencyKey: "key-qual-0003", at: t(1) });
    expect(a.ok && b.ok && a.view.projectId === b.view.projectId && !b.created).toBe(true);
    expect(service.list()).toHaveLength(1);
  });
});
