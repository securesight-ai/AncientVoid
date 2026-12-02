import {
  FABRIC_SCHEMA_VERSION,
  LearningApplyVerdict,
  LearningCurateFeed,
  LearningLesson,
  type Evidence as EvidenceT,
  type FailureFingerprint as FailureFingerprintT,
  type LearningApplyVerdict as LearningApplyVerdictT,
  type LearningCurateFeed as LearningCurateFeedT,
  type LearningLesson as LearningLessonT,
  type LearningMemoryScope,
  type RecoveryDecision as RecoveryDecisionT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.10b: evidenzbasierte Lernsätze → skills:curate.
 * Keine globale Auto-Policy (AC-P96-10 / Q22); kein Gate-Waiver (Q11).
 */

export interface ProduceLearningLessonInput {
  evidence: EvidenceT;
  /** Projekt-ID; Fallback: Fingerprint.projectId. */
  projectId?: string;
  /** Mindestens ein Evidence-ID; weitere Belege derselben Störung. */
  relatedEvidenceIds?: readonly string[];
  fingerprint?: FailureFingerprintT | null;
  fingerprintId?: string | null;
  recovery?: RecoveryDecisionT | null;
  scope?: LearningMemoryScope;
  lessonId?: string;
  recordedAt?: string;
  before?: string;
  after?: string;
  ruleSuggestion?: string | null;
}

export interface SkillCurateLesson {
  id: string;
  classification: "deterministic" | "probabilistic";
  evidence_task_ids: string[];
  diffs: string[];
  action: "regel-kandidat" | "vorschlag" | "skript-kandidat";
  suggestion?: string;
  /** Fabric-Metadaten für den Kurator (keine Policy-Mutation). */
  fabric?: {
    scope: LearningMemoryScope;
    authorization: LearningLessonT["authorization"];
    mutatesGlobalPolicy: false;
    skipsMandatoryGates: false;
    proposalOnly: boolean;
  };
}

function slugId(prefix: string, key: string): string {
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${prefix}-${slug || "x"}`;
}

function defaultScope(
  fingerprint: FailureFingerprintT | null | undefined,
): LearningMemoryScope {
  if (!fingerprint) return "factory";
  if (fingerprint.category === "architecture" || fingerprint.category === "integration") {
    return "project";
  }
  if (fingerprint.category === "policy" || fingerprint.category === "budget") {
    return "project";
  }
  return "factory";
}

function classificationFor(
  evidenceCount: number,
  recovery: RecoveryDecisionT | null | undefined,
): LearningLessonT["classification"] {
  if (evidenceCount >= 2) return "deterministic";
  if (recovery && recovery.identicalStreak >= 2) return "deterministic";
  return "probabilistic";
}

/**
 * Baut einen Lernsatz aus Evidence (+ optional Fingerprint/Recovery).
 * Pass-Evidence ohne Recovery liefert keinen Lernsatz (kein Noise).
 */
export function produceLearningLesson(
  input: ProduceLearningLessonInput,
):
  | { ok: true; lesson: LearningLessonT }
  | { ok: false; detail: string } {
  const { evidence } = input;
  if (evidence.result === "pass" && !input.recovery && !input.fingerprint) {
    return { ok: false, detail: "pass Evidence ohne Recovery ergibt keinen Lernsatz" };
  }

  const related = [
    ...new Set([evidence.id, ...(input.relatedEvidenceIds ?? [])]),
  ];
  if (related.length < 1) {
    return { ok: false, detail: "mindestens eine Evidence-ID nötig" };
  }

  const scope = input.scope ?? defaultScope(input.fingerprint);
  const fp = input.fingerprint ?? null;
  const recovery = input.recovery ?? null;
  const projectId = input.projectId ?? fp?.projectId;
  if (!projectId) {
    return { ok: false, detail: "projectId fehlt (weder Input noch Fingerprint)" };
  }
  const cause =
    fp?.normalizedFailure ??
    `Evidence ${evidence.result} für ${evidence.requirement} (oracle ${evidence.oracle})`;
  const decisions: string[] = [];
  if (recovery) {
    decisions.push(`recovery:${recovery.action}`);
    decisions.push(recovery.reason.slice(0, 500));
  } else if (evidence.result !== "pass") {
    decisions.push(`evidence:${evidence.result}`);
  }

  const before =
    input.before ??
    (fp
      ? `failure@${fp.gate}:${fp.normalizedFailure.slice(0, 200)}`
      : `evidence:${evidence.result}@${evidence.requirement}`);
  const after =
    input.after ??
    (recovery
      ? `recovery:${recovery.action}; reverification=${recovery.requiresReverification}`
      : "recorded-for-curate; no auto policy change");

  const lesson = LearningLesson.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id:
      input.lessonId ??
      slugId(
        "learn",
        fp?.groupingDigest?.slice(7, 19) ?? evidence.id,
      ),
    projectId,
    scope,
    classification: classificationFor(related.length, recovery),
    cause: cause.slice(0, 500),
    decisions: decisions.map((d) => d.slice(0, 500)).slice(0, 20),
    evidenceIds: related,
    requirement: evidence.requirement,
    fingerprintId: input.fingerprintId ?? recovery?.fingerprintId ?? null,
    groupingDigest: fp?.groupingDigest ?? recovery?.groupingDigest ?? null,
    category: fp?.category ?? null,
    gate: fp?.gate ?? null,
    before: before.slice(0, 500),
    after: after.slice(0, 500),
    ruleSuggestion: input.ruleSuggestion ?? null,
    authorization: scope === "global" ? "none" : "project_local",
    skipsMandatoryGates: false,
    mutatesGlobalPolicy: false,
    recordedAt: input.recordedAt ?? evidence.recordedAt,
  });

  return { ok: true, lesson };
}

/**
 * Decide how skills:curate may consume a lesson.
 * Global without human_authorized → proposal only / reject auto-apply (Q22).
 */
export function evaluateLearningApply(
  lesson: LearningLessonT,
  opts: { apply?: boolean } = {},
): LearningApplyVerdictT {
  if (lesson.skipsMandatoryGates !== false) {
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "rejected_gate_waiver",
      lessonId: lesson.id,
      detail: "Lernsatz darf Pflichtgates nicht überspringen (Q11)",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }
  if (lesson.mutatesGlobalPolicy !== false) {
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "rejected_policy_mutation",
      lessonId: lesson.id,
      detail: "mutatesGlobalPolicy am Artefakt verboten",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }
  if (lesson.evidenceIds.length < 1) {
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "rejected_missing_evidence",
      lessonId: lesson.id,
      detail: "Lernsatz ohne Evidence-Bezug",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }

  const wantsGlobal =
    lesson.scope === "global" || lesson.authorization === "human_authorized";
  if (wantsGlobal && lesson.authorization !== "human_authorized") {
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "rejected_global_auto",
      lessonId: lesson.id,
      detail: "globale Regel nur mit human_authorized / ADR (Q22)",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }
  if (lesson.scope === "global" && opts.apply) {
    // Auch mit human_authorized: dieser automatische Pfad mutiert nie Policy-Dateien.
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: true,
      code: "proposal_only",
      lessonId: lesson.id,
      detail: "global: nur Proposal; Policy-Diff braucht separaten ADR-Commit",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }
  if (lesson.scope === "global" || lesson.classification === "probabilistic") {
    return LearningApplyVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: true,
      code: "proposal_only",
      lessonId: lesson.id,
      detail: "Proposal für skills:curate (kein Policy-Diff)",
      mutatesGlobalPolicy: false,
      proposalOnly: true,
    });
  }

  return LearningApplyVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok: true,
    code: "accepted_local",
    lessonId: lesson.id,
    detail: "projektlokaler Hinweis für skills:curate (kein globaler Policy-Write)",
    mutatesGlobalPolicy: false,
    proposalOnly: false,
  });
}

/** Mappt LearningLesson → skills:curate-Lektionsform. */
export function toSkillCurateLesson(lesson: LearningLessonT): SkillCurateLesson {
  const verdict = evaluateLearningApply(lesson);
  const proposalOnly = verdict.proposalOnly || lesson.scope === "global";
  return {
    id: lesson.id,
    classification: lesson.classification,
    evidence_task_ids: [...lesson.evidenceIds],
    diffs: [],
    action: proposalOnly ? "vorschlag" : "regel-kandidat",
    suggestion: lesson.ruleSuggestion ?? lesson.cause,
    fabric: {
      scope: lesson.scope,
      authorization: lesson.authorization,
      mutatesGlobalPolicy: false,
      skipsMandatoryGates: false,
      proposalOnly,
    },
  };
}

export function buildLearningCurateFeed(
  lessons: readonly LearningLessonT[],
  opts: { projectId?: string | null; generatedAt?: string } = {},
): LearningCurateFeedT {
  return LearningCurateFeed.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    source: "fabric-evidence",
    projectId: opts.projectId ?? lessons[0]?.projectId ?? null,
    lessons: [...lessons],
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
  });
}

/**
 * Filtert Feed für den Kurator: globale Auto-Mutation fällt raus bzw.
 * landet nur als Proposal (Diffs bleiben leer).
 */
export function curateLessonsFromFeed(
  feed: LearningCurateFeedT,
): {
  lessons: SkillCurateLesson[];
  rejected: LearningApplyVerdictT[];
} {
  const lessons: SkillCurateLesson[] = [];
  const rejected: LearningApplyVerdictT[] = [];
  for (const raw of feed.lessons) {
    const lesson = LearningLesson.parse(raw);
    const verdict = evaluateLearningApply(lesson, { apply: false });
    if (!verdict.ok && verdict.code === "rejected_global_auto") {
      // Trotzdem als Proposal aufnehmen — nie verwerfen ohne Spur.
      lessons.push(toSkillCurateLesson(lesson));
      rejected.push(verdict);
      continue;
    }
    if (!verdict.ok) {
      rejected.push(verdict);
      continue;
    }
    lessons.push(toSkillCurateLesson(lesson));
  }
  return { lessons, rejected };
}
