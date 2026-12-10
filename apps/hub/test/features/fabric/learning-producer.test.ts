import { describe, expect, it } from "vitest";
import {
  Evidence,
  FABRIC_SCHEMA_VERSION,
  FailureFingerprint,
  LearningApplyVerdict,
  LearningCurateFeed,
  LearningLesson,
  RecoveryDecision,
} from "@ancientvoid/contracts";
import {
  buildLearningCurateFeed,
  curateLessonsFromFeed,
  evaluateLearningApply,
  produceLearningLesson,
  toSkillCurateLesson,
} from "../../../src/features/fabric/application/learning-producer.ts";
import { buildFailureFingerprint } from "../../../src/features/fabric/infrastructure/fingerprint-registry.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;
const at = "2026-12-02T04:00:00.000Z";

function evidence(
  overrides: Partial<Parameters<typeof Evidence.parse>[0]> = {},
) {
  return Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "evidence-auth-fail",
    requirement: "REQ-AUTH-001",
    oracle: "authentication-e2e",
    oracleVersion: "1.0.0",
    result: "fail",
    inputDigest: digest(10),
    contractDigest: digest(11),
    baseSha: sha(1),
    candidateSha: sha(2),
    toolchainDigest: digest(4),
    environmentDigest: digest(5),
    runnerId: "runner-verifier-1",
    durationMs: 40,
    artifactDigest: null,
    recordedAt: at,
    ...overrides,
  });
}

function fingerprint() {
  return buildFailureFingerprint({
    category: "implementation",
    gate: "e2e",
    oracleId: "authentication-e2e",
    errorCode: "assert-fail",
    component: "auth",
    normalizedFailure: "login redirect missing session cookie",
    contractRevision: 1,
    scopeId: "scope-auth",
    projectId: "project-001",
    recordedAt: at,
    baseSha: sha(1),
    candidateSha: sha(2),
  });
}

describe("EPIC-P96 T96.10b: Learning from Evidence → skills:curate", () => {
  it("produziert evidenzbasierten Lernsatz aus Fail-Evidence + Fingerprint", () => {
    const fp = fingerprint();
    const out = produceLearningLesson({
      evidence: evidence(),
      relatedEvidenceIds: ["evidence-auth-fail-2"],
      fingerprint: fp,
      fingerprintId: "fp-entry-001",
      lessonId: "learn-auth-cookie",
      ruleSuggestion: "assert session cookie after login redirect",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.detail);
    const lesson = LearningLesson.parse(out.lesson);
    expect(lesson.evidenceIds).toEqual([
      "evidence-auth-fail",
      "evidence-auth-fail-2",
    ]);
    expect(lesson.scope).toBe("factory");
    expect(lesson.skipsMandatoryGates).toBe(false);
    expect(lesson.mutatesGlobalPolicy).toBe(false);
    expect(lesson.classification).toBe("deterministic");
  });

  it("Pass ohne Recovery ergibt keinen Lernsatz", () => {
    const out = produceLearningLesson({
      evidence: evidence({ result: "pass", id: "evidence-auth-pass" }),
      projectId: "project-001",
    });
    expect(out.ok).toBe(false);
  });

  it("Q22: global ohne human_authorized → rejected_global_auto / proposalOnly", () => {
    const fp = fingerprint();
    const out = produceLearningLesson({
      evidence: evidence(),
      fingerprint: fp,
      scope: "global",
      lessonId: "learn-global-policy",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.detail);
    const verdict = evaluateLearningApply(out.lesson, { apply: true });
    expect(verdict.ok).toBe(false);
    expect(verdict.code).toBe("rejected_global_auto");
    expect(verdict.mutatesGlobalPolicy).toBe(false);
    expect(verdict.proposalOnly).toBe(true);
    expect(
      LearningApplyVerdict.safeParse({
        ...verdict,
        mutatesGlobalPolicy: true,
      }).success,
    ).toBe(false);
  });

  it("projektlokaler deterministischer Lernsatz → accepted_local, kein Policy-Write", () => {
    const fp = fingerprint();
    const out = produceLearningLesson({
      evidence: evidence(),
      relatedEvidenceIds: ["evidence-b"],
      fingerprint: fp,
      lessonId: "learn-local",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.detail);
    const verdict = evaluateLearningApply(out.lesson);
    expect(verdict.code).toBe("accepted_local");
    expect(verdict.mutatesGlobalPolicy).toBe(false);
    expect(verdict.proposalOnly).toBe(false);
    const mapped = toSkillCurateLesson(out.lesson);
    expect(mapped.diffs).toEqual([]);
    expect(mapped.fabric?.mutatesGlobalPolicy).toBe(false);
    expect(mapped.fabric?.skipsMandatoryGates).toBe(false);
  });

  it("Feed für skills:curate: globale Auto-Lektion wird Proposal, Diffs bleiben leer", () => {
    const fp = fingerprint();
    const a = produceLearningLesson({
      evidence: evidence({ id: "evidence-a" }),
      relatedEvidenceIds: ["evidence-b"],
      fingerprint: fp,
      lessonId: "learn-local-feed",
    });
    const b = produceLearningLesson({
      evidence: evidence({ id: "evidence-c" }),
      fingerprint: fp,
      scope: "global",
      lessonId: "learn-global-feed",
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) throw new Error("produce failed");
    const feed = buildLearningCurateFeed([a.lesson, b.lesson], {
      projectId: "project-001",
      generatedAt: at,
    });
    expect(LearningCurateFeed.parse(feed).source).toBe("fabric-evidence");
    const { lessons, rejected } = curateLessonsFromFeed(feed);
    expect(lessons.every((l) => l.diffs.length === 0)).toBe(true);
    expect(lessons.some((l) => l.fabric?.proposalOnly)).toBe(true);
    expect(rejected.some((r) => r.code === "rejected_global_auto")).toBe(true);
  });

  it("Recovery-Decision fließt in before/after; Q11 skipsMandatoryGates bleibt false", () => {
    const fp = fingerprint();
    const recovery = RecoveryDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      action: "repair",
      reason: "identical implementation failure streak",
      fingerprintId: "fp-entry-001",
      groupingDigest: fp.groupingDigest,
      identicalStreak: 2,
      skipsMandatoryGates: false,
      requiresReverification: true,
      lease: null,
      registryStatus: "recurring",
      at,
    });
    const out = produceLearningLesson({
      evidence: evidence(),
      fingerprint: fp,
      recovery,
      lessonId: "learn-repair",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.detail);
    expect(out.lesson.skipsMandatoryGates).toBe(false);
    expect(out.lesson.after).toContain("reverification=true");
    expect(FailureFingerprint.parse(fp).groupingDigest).toBe(fp.groupingDigest);
  });
});
