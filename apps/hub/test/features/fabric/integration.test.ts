import { describe, expect, it } from "vitest";
import { FabricIntegrationController, buildCombinedCandidate, ownershipConflicts } from "../../../src/features/fabric/application/integration-controller.ts";
import { FabricProjectRuntime, createFabricProjectRecord } from "../../../src/features/fabric/domain/project-runtime.ts";
import { evaluateReleaseGate } from "../../../src/features/fabric/domain/release-gate.ts";
import { sha, at, integrationCaps, project, evidence, candidate } from "./integration.support.ts";

describe("EPIC-P96 T96.8: Integration Controller / Release-Gate / CAS", () => {
  it("buildCombinedCandidate: Ownership-Konflikt blockiert Kombikandidat", () => {
    const conflict = buildCombinedCandidate({
      projectId: "project-demo",
      baseSha: sha(1),
      combinedSha: sha(9),
      planRevision: 1,
      constituents: [
        {
          taskId: "task-a",
          factoryId: "factory-a",
          candidateSha: sha(2),
          ownership: { write: ["src/auth/**"], read: [], resources: ["api.authentication"] },
        },
        {
          taskId: "task-b",
          factoryId: "factory-b",
          candidateSha: sha(3),
          ownership: { write: ["src/auth/session.ts"], read: [], resources: [] },
        },
      ],
      at: at(0),
    });
    expect(conflict.ok).toBe(false);
    if (conflict.ok) throw new Error("expected conflict");
    expect(conflict.reason).toBe("ownership_conflict");
    expect(ownershipConflicts(
      { write: ["src/auth/**"], read: [], resources: ["api.authentication"] },
      { write: ["src/other/**"], read: [], resources: ["api.authentication"] },
    )).toBe(true);
  });

  it("Q03/AC-P96-8: Builder-Promotion ist verboten", () => {
    const cand = candidate();
    expect(cand.constituents).toHaveLength(2);
    const gate = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "builder", capabilities: ["task.execute", "workspace.write"] },
    });
    expect(gate.ok).toBe(false);
    expect(gate.code).toBe("builder_promotion_forbidden");
  });

  it("AC-P96-5/Q12/Q13: stale/unknown/fehlende Evidence blockieren Freigabe", () => {
    const cand = candidate();
    const stale = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "stale", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(stale.ok).toBe(false);
    expect(stale.code).toBe("evidence_stale");

    const unknown = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "unknown", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(unknown.code).toBe("evidence_unknown");

    const missing = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(missing.code).toBe("evidence_missing");
    expect(missing.blocked).toContain("REQ-B-001");
  });

  it("Q14/AC-P96-6: lokal pass, kombiniert fail → kein Merge", () => {
    const cand = candidate();
    const ctrl = new FabricIntegrationController();
    const result = ctrl.integrateAndEnqueue({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "fail", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
        // lokal grün auf Einzel-SHAs zählt für Freigabe nicht
        evidence("REQ-B-001", "pass", sha(3)),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
      at: at(2),
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected block");
    expect(result.gate.code).toBe("combined_fail");
    expect(result.report.status).toBe("blocked");
    expect(ctrl.queue.nextQueued()).toBeUndefined();
  });

  it("T96.15 (PM96-2): ein pass auf demselben Kandidaten schlägt kein fail — widersprüchliche Evidence blockiert", () => {
    const cand = candidate();
    const ctrl = new FabricIntegrationController();
    const ev = (req: string, result: "pass" | "fail", runnerId = "runner-verifier-1") => ({ ...evidence(req, result, cand.combinedSha), id: `evidence-${req.toLowerCase()}-${result}-${runnerId}`, runnerId });
    const result = ctrl.integrateAndEnqueue({
      project: project(),
      candidate: cand,
      evidence: [ev("REQ-A-001", "pass"), ev("REQ-B-001", "pass"), ev("REQ-B-001", "fail"), ev("AC-P96-1", "pass")],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
      at: at(2),
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected block");
    expect(result.gate.code).toBe("combined_fail");
    expect(result.gate.blocked).toContain("REQ-B-001");
  });

  it("T96.15 (PM96-2): Evidence eines nicht vertrauenswürdigen Runners zählt am Gate nicht — Allowlist hier, nicht beim Producer", () => {
    const cand = candidate();
    const ctrl = new FabricIntegrationController();
    const untrusted = { ...evidence("REQ-B-001", "pass", cand.combinedSha), runnerId: "builder-self-1" };
    const input = (extra: { trustedRunnerIds?: readonly string[] } = {}) => ({
      project: project(),
      candidate: cand,
      evidence: [evidence("REQ-A-001", "pass", cand.combinedSha), untrusted, evidence("AC-P96-1", "pass", cand.combinedSha)],
      observedTargetSha: sha(1),
      actor: { role: "integration" as const, capabilities: integrationCaps },
      at: at(2),
      ...extra,
    });
    const blocked = ctrl.integrateAndEnqueue(input());
    expect(blocked.ok).toBe(false);
    if (blocked.ok) throw new Error("expected block");
    expect(blocked.gate.code).toBe("evidence_unknown");
    expect(blocked.gate.blocked).toContain("REQ-B-001");
    // Die Allowlist des Hub hebt den Runner — der Producer allein war vorher die einzige Schranke.
    const allowed = ctrl.integrateAndEnqueue(input({ trustedRunnerIds: ["runner-verifier-1", "builder-self-1"] }));
    expect(allowed.ok).toBe(true);
  });

  it("Q15: Zielbranch-Drift invalidiert Evidence/Freigabe", () => {
    const cand = candidate(sha(9), sha(1));
    const gate = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(7),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(gate.ok).toBe(false);
    expect(gate.code).toBe("target_drift");
  });

  it("happy path: Gate → Queue → CAS → completed + Outbox idempotent (Q16)", () => {
    const cand = candidate();
    const ev = [
      evidence("REQ-A-001", "pass", cand.combinedSha),
      evidence("REQ-B-001", "pass", cand.combinedSha),
      evidence("AC-P96-1", "pass", cand.combinedSha),
    ];
    const factoryContract = {
      schemaVersion: 1 as const,
      id: "factory-a",
      blueprint: "general-purpose" as const,
      projectId: "project-demo",
      revision: 1,
      objective: "a",
      requirements: ["REQ-A-001", "REQ-B-001"],
      ownership: { write: ["src/a/**"], read: ["**"], resources: [] },
      dependencies: [],
      deliverables: ["implementation"],
      verification: { required: ["unit"] },
      budget: {
        maxActiveAgents: 1,
        maxRepairAttempts: 1,
        maxReplans: 1,
        maxRuntimeMinutes: 30,
        completionReserveMinutes: 0,
      },
      policyRef: "p96-v1",
    };
    const runtime = new FabricProjectRuntime(
      createFabricProjectRecord({
        project: project(),
        factories: [factoryContract],
        tasks: [
          {
            schemaVersion: 1,
            id: "task-a",
            factoryId: "factory-a",
            projectId: "project-demo",
            planRevision: 3,
            objective: "a",
            requirements: ["REQ-A-001"],
            dependsOn: [],
          },
        ],
        planRevision: 3,
        at: at(0),
        phase: "integrating",
      }),
    );

    const ctrl = new FabricIntegrationController();
    const enq = ctrl.integrateAndEnqueue({
      project: project(),
      candidate: cand,
      evidence: ev,
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
      at: at(3),
      runtime,
    });
    expect(enq.ok).toBe(true);
    if (!enq.ok) throw new Error(enq.gate.detail);

    const again = ctrl.integrateAndEnqueue({
      project: project(),
      candidate: cand,
      evidence: ev,
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
      at: at(4),
      runtime,
    });
    expect(again.ok).toBe(true);
    if (!again.ok) throw new Error("idempotent enqueue");
    expect(again.enqueue.created).toBe(false);
    expect(again.enqueue.entry.id).toBe(enq.enqueue.entry.id);

    const promoteKeys = runtime.snapshot().outbox.filter((o) => o.kind === "integration.promote");
    expect(promoteKeys).toHaveLength(1);

    const fin = ctrl.finalizePromotion({
      project: project(),
      entryId: enq.enqueue.entry.id,
      observedTipSha: sha(1),
      finalSha: cand.combinedSha,
      gate: enq.gate,
      evidenceIds: ev.map((e) => e.id),
      planRevision: 3,
      at: at(5),
      runtime,
    });
    expect(fin.ok).toBe(true);
    if (!fin.ok) throw new Error(fin.cas.detail);
    expect(fin.report.status).toBe("completed");
    expect(fin.report.finalSha).toBe(cand.combinedSha);
    expect(runtime.phase()).toBe("completed");

    const fin2 = ctrl.finalizePromotion({
      project: project(),
      entryId: enq.enqueue.entry.id,
      observedTipSha: sha(1),
      finalSha: cand.combinedSha,
      gate: enq.gate,
      evidenceIds: ev.map((e) => e.id),
      planRevision: 3,
      at: at(6),
      runtime,
    });
    expect(fin2.ok).toBe(true);
    if (!fin2.ok) throw new Error("expected idempotent");
    expect(fin2.report.note).toMatch(/Idempotent/);
  });

});
