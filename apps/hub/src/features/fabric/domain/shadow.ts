import {
  FABRIC_SCHEMA_VERSION,
  LoopShadowNote,
  LoopVerdictNote,
  QualificationProfile,
  QualificationVerdict,
  ShadowFinalizeResult,
  ShadowParityReport,
  ShadowWatch,
  type FabricPromotion,
  type FabricQualification,
  type LoopShadowNote as LoopShadowNoteT,
  type LoopVerdictNote as LoopVerdictNoteT,
  type QualificationFixtureResult,
  type QualificationProfile as QualificationProfileT,
  type QualificationVerdict as QualificationVerdictT,
  type ShadowFinalizeResult as ShadowFinalizeResultT,
  type ShadowParityPair,
  type ShadowParityReport as ShadowParityReportT,
  type ShadowWatch as ShadowWatchT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.9: Shadow-Abschluss, Parität, Watch, Auto-Qualifikation.
 * Shadow merged nie (AC-P96-9 / Q20); Legacy-`darkFactory.merge` mappt Q21.
 */

const clip = (s: string, max = 500) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

const DEFAULT_CATEGORIES = [
  "representative",
  "negative",
  "robustness",
  "false-approve",
  "restart",
  "policy",
] as const;

/** Legacy-`merge` → Promotion; explizites `promotion` gewinnt (Q21). */
export function migrateLegacyDarkMerge(input: {
  merge?: boolean;
  promotion?: FabricPromotion;
}): FabricPromotion {
  if (input.promotion) return input.promotion;
  if (input.merge === false) return "shadowed";
  if (input.merge === true) return "auto";
  return "auto";
}

export function buildShadowWatch(input: {
  projectId: string;
  startedAt: string;
  watchMinutes: number;
}): ShadowWatchT {
  const startMs = Date.parse(input.startedAt);
  const until = new Date(startMs + Math.max(0, input.watchMinutes) * 60_000).toISOString();
  return ShadowWatch.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    projectId: input.projectId,
    startedAt: input.startedAt,
    watchUntil: until,
    complete: input.watchMinutes <= 0,
  });
}

export function isShadowWatchComplete(watch: ShadowWatchT, nowIso: string): boolean {
  if (watch.complete) return true;
  return Date.parse(nowIso) >= Date.parse(watch.watchUntil);
}

/**
 * Parität: Merge- und Block-Übereinstimmung getrennt; unknown/reverts separat.
 */
export function evaluateShadowParity(input: {
  projectId: string;
  pairs: readonly ShadowParityPair[];
  at: string;
}): ShadowParityReportT {
  const unknownIds: string[] = [];
  const invalidatedIds: string[] = [];
  let mergeAgree = true;
  let blockAgree = true;
  let hasMergePair = false;
  let hasBlockPair = false;

  for (const pair of input.pairs) {
    if (pair.reverted) {
      invalidatedIds.push(pair.id);
      continue;
    }
    if (pair.candidate === "unknown" || pair.reference === "unknown") {
      unknownIds.push(pair.id);
      continue;
    }
    const bothMerge = pair.candidate === "merge" && pair.reference === "merge";
    const bothBlock = pair.candidate === "block" && pair.reference === "block";
    if (pair.candidate === "merge" || pair.reference === "merge") {
      hasMergePair = true;
      if (!bothMerge) mergeAgree = false;
    }
    if (pair.candidate === "block" || pair.reference === "block") {
      hasBlockPair = true;
      if (!bothBlock) blockAgree = false;
    }
    if (!bothMerge && !bothBlock) {
      // Uneinig: zählt gegen die jeweilige Seite.
      if (pair.candidate === "merge" || pair.reference === "merge") mergeAgree = false;
      if (pair.candidate === "block" || pair.reference === "block") blockAgree = false;
    }
  }

  return ShadowParityReport.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    projectId: input.projectId,
    pairs: [...input.pairs],
    mergeAgreement: hasMergePair ? mergeAgree : true,
    blockAgreement: hasBlockPair ? blockAgree : true,
    unknownIds,
    invalidatedIds,
    at: input.at,
  });
}

/** Automatisiertes Qualifikationsprofil (Default-Kategorien Konzept §8). */
export function defaultAutomatedQualificationProfile(id = "qual-automated"): QualificationProfileT {
  return QualificationProfile.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    mode: "automated",
    requiredCategories: [...DEFAULT_CATEGORIES],
  });
}

/**
 * AC-P96-9: Auto-Qualifikation ohne Human-Shadow möglich.
 * `human-shadow`/`both` verlangen zusätzlich menschliche Belege (hier: Flag).
 */
export function evaluateQualification(input: {
  profile: QualificationProfileT;
  fixtures: readonly QualificationFixtureResult[];
  /** Bei human-shadow/both: liegt ein menschliches Shadow-Urteil vor? */
  humanShadowPresent?: boolean;
}): QualificationVerdictT {
  const { profile, fixtures } = input;
  if (profile.mode === "none") {
    return QualificationVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: true,
      mode: profile.mode,
      requiresHumanShadow: false,
      passedCategories: [],
      failedCategories: [],
      missingCategories: [],
      detail: "Zusätzliche Qualifikation deaktiviert (Pflicht-Abnahme bleibt)",
    });
  }

  const requiresHuman =
    profile.mode === "human-shadow" || profile.mode === "both";
  if (requiresHuman && !input.humanShadowPresent) {
    return QualificationVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      mode: profile.mode,
      requiresHumanShadow: true,
      passedCategories: [],
      failedCategories: [],
      missingCategories: [...profile.requiredCategories],
      detail: "Human-Shadow fehlt — Qualifikation nicht abgeschlossen",
    });
  }

  if (profile.mode === "human-shadow") {
    return QualificationVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: true,
      mode: profile.mode,
      requiresHumanShadow: true,
      passedCategories: ["human-shadow"],
      failedCategories: [],
      missingCategories: [],
      detail: "Human-Shadow vorhanden",
    });
  }

  // automated | both: Fixture-Kategorien
  const byCat = new Map<string, boolean[]>();
  for (const f of fixtures) {
    const list = byCat.get(f.category) ?? [];
    list.push(f.passed);
    byCat.set(f.category, list);
  }

  const passedCategories: string[] = [];
  const failedCategories: string[] = [];
  const missingCategories: string[] = [];

  for (const cat of profile.requiredCategories) {
    const results = byCat.get(cat);
    if (!results || results.length === 0) {
      missingCategories.push(cat);
      continue;
    }
    if (results.every(Boolean)) passedCategories.push(cat);
    else failedCategories.push(cat);
  }

  const ok = missingCategories.length === 0 && failedCategories.length === 0;
  return QualificationVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok,
    mode: profile.mode,
    requiresHumanShadow: false,
    passedCategories,
    failedCategories,
    missingCategories,
    detail: ok
      ? `Automatisierte Qualifikation bestanden (${passedCategories.length} Kategorien)`
      : clip(
          [
            failedCategories.length ? `rot: ${failedCategories.join(",")}` : "",
            missingCategories.length ? `fehlt: ${missingCategories.join(",")}` : "",
          ]
            .filter(Boolean)
            .join("; ") || "Qualifikation unvollständig",
        ),
  });
}

export interface FinalizeShadowInput {
  projectId: string;
  promotion: FabricPromotion;
  candidateSha?: string | null;
  prUrl?: string | null;
  decision?: "merge" | "block" | "unknown";
  pairs?: readonly ShadowParityPair[];
  watchMinutes?: number;
  qualification?: {
    mode: FabricQualification;
    fixtures?: readonly QualificationFixtureResult[];
    humanShadowPresent?: boolean;
  };
  satisfied?: string[];
  at: string;
  /** Für Watch-Vollständigkeit; Default = `at`. */
  now?: string;
}

/**
 * Shadow-Abschluss: immer `merged:false`, Status `shadowed`.
 * Erzeugt `loop.verdict` / `loop.shadow` Payloads (AC-P96-9 / Q20).
 */
export function finalizeShadow(input: FinalizeShadowInput): ShadowFinalizeResultT {
  if (input.promotion !== "shadowed") {
    throw new Error(`finalizeShadow nur bei promotion:shadowed (ist ${input.promotion})`);
  }

  const at = input.at;
  const now = input.now ?? at;
  const watchMinutes = input.watchMinutes ?? 0;
  const watch = buildShadowWatch({
    projectId: input.projectId,
    startedAt: at,
    watchMinutes,
  });
  const watchComplete = isShadowWatchComplete(watch, now);

  const pairs = input.pairs ?? [];
  const parity = evaluateShadowParity({
    projectId: input.projectId,
    pairs,
    at,
  });

  const decision = input.decision ?? "merge";
  const verdict: LoopVerdictNoteT = LoopVerdictNote.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    kind: "loop.verdict",
    projectId: input.projectId,
    candidateSha: input.candidateSha ?? null,
    decision,
    promotion: "shadowed",
    detail: clip(
      decision === "merge"
        ? "Shadow-Urteil: würde mergen — Merge unterbleibt"
        : decision === "block"
          ? "Shadow-Urteil: blockieren"
          : "Shadow-Urteil: unbekannt",
    ),
    at,
  });

  const shadow: LoopShadowNoteT = LoopShadowNote.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    kind: "loop.shadow",
    projectId: input.projectId,
    candidateSha: input.candidateSha ?? null,
    mergeAgreement: parity.mergeAgreement,
    blockAgreement: parity.blockAgreement,
    unknownCount: parity.unknownIds.length,
    invalidatedByRevert: parity.invalidatedIds.length > 0,
    watchUntil: watchMinutes > 0 ? watch.watchUntil : null,
    watchComplete,
    detail: clip(
      [
        `Parität merge=${parity.mergeAgreement} block=${parity.blockAgreement}`,
        parity.unknownIds.length ? `unknown=${parity.unknownIds.length}` : "",
        parity.invalidatedIds.length ? `invalidated=${parity.invalidatedIds.length}` : "",
        watchMinutes > 0
          ? watchComplete
            ? "Watch fertig"
            : `Watch bis ${watch.watchUntil}`
          : "kein Watch",
      ]
        .filter(Boolean)
        .join("; "),
    ),
    at,
  });

  let qualification: QualificationVerdictT | null = null;
  if (input.qualification) {
    const profile = QualificationProfile.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "qual-run",
      mode: input.qualification.mode,
      requiredCategories: [...DEFAULT_CATEGORIES],
    });
    qualification = evaluateQualification({
      profile,
      fixtures: input.qualification.fixtures ?? [],
      ...(input.qualification.humanShadowPresent !== undefined
        ? { humanShadowPresent: input.qualification.humanShadowPresent }
        : {}),
    });
  }

  return ShadowFinalizeResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    status: "shadowed",
    merged: false,
    projectId: input.projectId,
    candidateSha: input.candidateSha ?? null,
    prUrl: input.prUrl ?? null,
    verdict,
    shadow,
    qualification,
    satisfied: input.satisfied ?? [],
    at,
  });
}

/** Hard guard: Shadow-Promotion darf Merge-Freigabe nie erteilen. */
export function shadowAllowsMerge(promotion: FabricPromotion): boolean {
  return promotion !== "shadowed" && promotion !== "ask";
}
