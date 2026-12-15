import { describe, expect, it } from "vitest";
import type { ProjectSpec} from "@ancientvoid/contracts";
import { FABRIC_SCHEMA_VERSION, ProvenanceValidation } from "@ancientvoid/contracts";
import { FabricIntegrationController } from "../../../src/features/fabric/application/integration-controller.ts";
import { FabricMergeQueue } from "../../../src/features/fabric/domain/merge-queue.ts";
import { evaluateReleaseGate } from "../../../src/features/fabric/domain/release-gate.ts";
import { sha, at, integrationCaps, project, evidence, candidate } from "./integration.support.ts";

describe("EPIC-P96 T96.8: Integration — CAS, Promotion, Quarantäne", () => {

  it("CAS-Mismatch: Tip geändert → kein Merge, Queue cas_failed", () => {
    const cand = candidate();
    const queue = new FabricMergeQueue();
    const ctrl = new FabricIntegrationController(queue);
    const enq = ctrl.integrateAndEnqueue({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "root", capabilities: integrationCaps },
      at: at(1),
    });
    expect(enq.ok).toBe(true);
    if (!enq.ok) throw new Error(enq.gate.detail);

    const fin = ctrl.finalizePromotion({
      project: project(),
      entryId: enq.enqueue.entry.id,
      observedTipSha: sha(8),
      finalSha: cand.combinedSha,
      gate: enq.gate,
      evidenceIds: [],
      planRevision: 3,
      at: at(2),
    });
    expect(fin.ok).toBe(false);
    if (fin.ok) throw new Error("expected cas fail");
    expect(fin.cas.reason).toBe("cas_mismatch");
    expect(fin.report.status).toBe("blocked");
    expect(queue.get(enq.enqueue.entry.id)?.status).toBe("cas_failed");
  });

  it("promotion shadowed/ask: nie auto-merge; missing capability deny", () => {
    const cand = candidate();
    const shadow = evaluateReleaseGate({
      project: project({ promotion: "shadowed" }),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(shadow.code).toBe("promotion_shadowed");

    const ask = evaluateReleaseGate({
      project: project({ promotion: "ask" }),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
    });
    expect(ask.code).toBe("promotion_ask");

    const noCap = evaluateReleaseGate({
      project: project(),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "verification", capabilities: ["task.read", "verification.run"] },
    });
    expect(noCap.code).toBe("missing_capability");
  });

  it("provenance required + absent → block (Hook für T96.13a)", () => {
    const cand = candidate();
    const gate = evaluateReleaseGate({
      project: project({ provenanceProfile: "required" }),
      candidate: cand,
      evidence: [
        evidence("REQ-A-001", "pass", cand.combinedSha),
        evidence("REQ-B-001", "pass", cand.combinedSha),
        evidence("AC-P96-1", "pass", cand.combinedSha),
      ],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: integrationCaps },
      provenancePresent: false,
    });
    expect(gate.code).toBe("provenance_required_missing");
  });

  it("AC-P96-13: Quarantäne umgeht nichts — auch mit grüner Evidence; air-gapped läuft mit best-effort weiter", () => {
    const cand = candidate();
    const green = [evidence("REQ-A-001", "pass", cand.combinedSha), evidence("REQ-B-001", "pass", cand.combinedSha), evidence("AC-P96-1", "pass", cand.combinedSha)];
    const validation = (syncStatus: "local" | "quarantined", profile: "required" | "best-effort") =>
      ProvenanceValidation.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: true,
        code: "ok",
        detail: "Manifest validiert",
        captureStatus: "captured",
        syncStatus,
        provenancePresent: true,
        profile,
        syncPolicy: profile === "required" ? "private-required" : "local-only",
      });
    const gate = (project: ProjectSpec, provenanceValidation: ProvenanceValidation) =>
      evaluateReleaseGate({ project, candidate: cand, evidence: green, observedTargetSha: sha(1), actor: { role: "integration", capabilities: integrationCaps }, provenanceValidation });

    // Quarantäne: alle Pflichtkriterien grün, Sync unter Quarantäne — keine Freigabe, in beiden Profilen.
    for (const profile of ["best-effort", "required"] as const) {
      const quarantined = gate(project({ provenanceProfile: profile }), validation("quarantined", profile));
      expect(quarantined.ok).toBe(false);
      if (!quarantined.ok) expect(quarantined.code).toBe("provenance_quarantined");
    }
    // Air-gapped/local ohne Entire-Cloud: best-effort bleibt lauffähig.
    const offline = gate(project(), validation("local", "best-effort"));
    expect(offline.ok).toBe(true);
    // required-Profil mit privater Sync-Pflicht: lokal alleine reicht nicht — kein stiller Downgrade.
    const localOnly = gate(project({ provenanceProfile: "required", syncPolicy: "private-required" }), validation("local", "required"));
    expect(localOnly.ok).toBe(false);
    if (!localOnly.ok) expect(localOnly.code).toBe("sync_policy_violation");
  });
});
