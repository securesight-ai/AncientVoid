import {
  BUILDER_FORBIDDEN_RESOURCES,
  Evidence,
  EvidenceProducerVerdict,
  FABRIC_SCHEMA_VERSION,
  HoldoutBatchVerdict,
  NegativFixtureBatchVerdict,
  type ComparisonOracleSpec,
  type Evidence as EvidenceT,
  type EvidenceProducerRejectCode,
  type EvidenceProducerVerdict as EvidenceProducerVerdictT,
  type FabricCapability,
  type FabricGrantRole,
  type HoldoutBatchVerdict as HoldoutBatchVerdictT,
  type HoldoutScenario,
  type NegativFixture,
  type NegativFixtureBatchVerdict as NegativFixtureBatchVerdictT,
  type OracleRunObservation,
} from "@ancientvoid/contracts";
import {
  assertBuilderWorkspaceIsolation,
  type BuilderIsolationCheckInput,
} from "./isolation-spike.ts";

/**
 * EPIC-P96 T96.7: Inner Oracle / Evidence Producer.
 * Authentifizierte Evidence nur aus geschützter Trust-Domain; Builder ohne
 * Hidden-Fixtures / Evaluator-Secrets / Selbstzeugnis (AC-P96-5/8, Q12/Q18).
 */

const TRUSTED_RUNNER_PREFIXES = ["runner-verifier-", "runner-oracle-", "factory-oracle-"] as const;

export interface ProduceEvidenceContext {
  oracle: ComparisonOracleSpec;
  observation: OracleRunObservation;
  /** Erwartete Base/Candidate SHAs des Kandidaten. */
  expectedBaseSha: string;
  expectedCandidateSha: string;
  capabilities: readonly FabricCapability[];
  isolation: BuilderIsolationCheckInput;
  /** Erlaubte Runner-IDs; leer = Prefix-Allowlist. */
  trustedRunnerIds?: readonly string[];
  /** Explizite Evidence-ID; sonst aus Observation abgeleitet. */
  evidenceId?: string;
}

function verdict(partial: {
  ok: boolean;
  code: EvidenceProducerRejectCode;
  detail: string;
  evidenceId?: string | null;
  requirement?: string | null;
}): EvidenceProducerVerdictT {
  return EvidenceProducerVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    evidenceId: null,
    requirement: null,
    ...partial,
  });
}

/** T96.15: dieselbe Regel für Producer und Release-Gate — Allowlist des Hub, sonst Präfixe. */
export function isTrustedRunner(
  runnerId: string,
  allowlist: readonly string[] | undefined,
): boolean {
  if (allowlist && allowlist.length > 0) {
    return allowlist.includes(runnerId);
  }
  return TRUSTED_RUNNER_PREFIXES.some((p) => runnerId.startsWith(p));
}

function builderAttestingProtected(
  role: FabricGrantRole,
  trustDomain: ComparisonOracleSpec["trustDomain"],
): boolean {
  return role === "builder" && trustDomain === "protected-verification";
}

/**
 * Wandelt eine Orakel-Beobachtung in Evidence um oder lehnt laut ab.
 * `unknown`/`stale` werden als Evidence akzeptiert (nie als Pass im Gate),
 * aber unvollständige/manipulierte Beobachtungen nie.
 */
export function produceEvidence(
  ctx: ProduceEvidenceContext,
): { ok: true; evidence: EvidenceT; verdict: EvidenceProducerVerdictT } | {
  ok: false;
  verdict: EvidenceProducerVerdictT;
} {
  const { oracle, observation: obs } = ctx;

  if (obs.oracleId !== oracle.id || obs.oracleVersion !== oracle.version) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "oracle_mismatch",
        detail: `Observation oracle ${obs.oracleId}@${obs.oracleVersion} ≠ ${oracle.id}@${oracle.version}`,
        requirement: obs.requirement,
      }),
    };
  }

  if (obs.requirement !== oracle.requirement) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "oracle_mismatch",
        detail: `Requirement ${obs.requirement} ≠ oracle ${oracle.requirement}`,
        requirement: obs.requirement,
      }),
    };
  }

  if (obs.contractDigest !== oracle.contractDigest) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "oracle_mismatch",
        detail: "contractDigest weicht vom eingefrorenen Orakel ab",
        requirement: obs.requirement,
      }),
    };
  }

  if (obs.inputDigest !== oracle.fixtureDigest) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "oracle_mismatch",
        detail: "inputDigest ≠ eingefrorener fixtureDigest (Holdout/Comparison)",
        requirement: obs.requirement,
      }),
    };
  }

  if (
    obs.baseSha !== ctx.expectedBaseSha ||
    obs.candidateSha !== ctx.expectedCandidateSha
  ) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "sha_mismatch",
        detail: "Observation-SHAs weichen vom Kandidaten ab",
        requirement: obs.requirement,
      }),
    };
  }

  const isolation = assertBuilderWorkspaceIsolation(ctx.isolation);
  if (!isolation.ok) {
    const code =
      isolation.code === "hidden_fixtures"
        ? "builder_hidden_fixtures"
        : isolation.code === "forbidden_resource"
          ? "builder_forbidden_resource"
          : "trust_domain_violation";
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code,
        detail: isolation.detail,
        requirement: obs.requirement,
      }),
    };
  }

  if (builderAttestingProtected(obs.producerRole, oracle.trustDomain)) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "builder_self_attest",
        detail: "Builder darf keine protected-verification Evidence attestieren (Q18)",
        requirement: obs.requirement,
      }),
    };
  }

  if (obs.producerRole === "builder" && !ctx.capabilities.includes("evidence.produce")) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "missing_capability",
        detail: "Grant trägt evidence.produce nicht",
        requirement: obs.requirement,
      }),
    };
  }

  if (
    oracle.trustDomain === "protected-verification" &&
    !ctx.capabilities.includes("verification.run") &&
    obs.producerRole !== "verification" &&
    obs.producerRole !== "integration" &&
    obs.producerRole !== "root"
  ) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "missing_capability",
        detail: "protected Oracle braucht verification.run oder Verifier-Rolle",
        requirement: obs.requirement,
      }),
    };
  }

  if (!isTrustedRunner(obs.runnerId, ctx.trustedRunnerIds)) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "untrusted_runner",
        detail: `Runner ${obs.runnerId} nicht in Allowlist (kein Agent-Selbstzeugnis)`,
        requirement: obs.requirement,
      }),
    };
  }

  if (
    obs.producerRole === "builder" &&
    (obs.runnerId.startsWith("builder-") || obs.runnerId.includes("self"))
  ) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "builder_self_attest",
        detail: "Builder-Selbstzeugnis als Runner abgelehnt (Q12)",
        requirement: obs.requirement,
      }),
    };
  }

  // Manipuliert: pass behauptet, aber expectedDigest verfehlt (wenn gesetzt).
  if (
    oracle.expectedDigest !== null &&
    obs.result === "pass" &&
    obs.artifactDigest !== null &&
    obs.artifactDigest !== oracle.expectedDigest
  ) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "manipulated_result",
        detail: "pass mit abweichendem artifactDigest (manipuliert)",
        requirement: obs.requirement,
      }),
    };
  }

  const evidenceId =
    ctx.evidenceId ??
    `evidence-${obs.requirement.toLowerCase().replace(/_/g, "-").slice(0, 40)}`;

  const evidence = Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: evidenceId,
    requirement: obs.requirement,
    oracle: obs.oracleId,
    oracleVersion: obs.oracleVersion,
    result: obs.result,
    inputDigest: obs.inputDigest,
    contractDigest: obs.contractDigest,
    baseSha: obs.baseSha,
    candidateSha: obs.candidateSha,
    toolchainDigest: obs.toolchainDigest,
    environmentDigest: obs.environmentDigest,
    runnerId: obs.runnerId,
    durationMs: obs.durationMs,
    artifactDigest: obs.artifactDigest,
    recordedAt: obs.recordedAt,
  });

  return {
    ok: true,
    evidence,
    verdict: verdict({
      ok: true,
      code: "ok",
      detail: "Evidence produziert",
      evidenceId: evidence.id,
      requirement: evidence.requirement,
    }),
  };
}

/** Pflicht-Holdouts: jedes mandatory braucht pass-Evidence vom selben Oracle. */
export function evaluateHoldoutBatch(input: {
  scenarios: readonly HoldoutScenario[];
  evidence: readonly EvidenceT[];
  candidateSha: string;
  baseSha: string;
}): HoldoutBatchVerdictT {
  const satisfied: string[] = [];
  const blocked: string[] = [];
  let failCode: EvidenceProducerRejectCode = "ok";
  let failDetail = "Holdouts bestanden";

  for (const s of input.scenarios) {
    if (!s.mandatory) continue;
    const match = input.evidence.find(
      (e) =>
        e.requirement === s.requirement &&
        e.oracle === s.oracleId &&
        e.inputDigest === s.inputDigest &&
        e.candidateSha === input.candidateSha &&
        e.baseSha === input.baseSha,
    );
    if (!match) {
      blocked.push(s.id);
      failCode = "holdout_missing";
      failDetail = `Holdout ${s.id} ohne Evidence`;
      continue;
    }
    if (match.result !== "pass") {
      blocked.push(s.id);
      failCode =
        match.result === "stale" || match.result === "unknown"
          ? "stale_or_unknown_mandatory"
          : "holdout_failed";
      failDetail = `Holdout ${s.id}: ${match.result}`;
      continue;
    }
    satisfied.push(s.id);
  }

  return HoldoutBatchVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok: blocked.length === 0,
    code: failCode,
    detail: failDetail,
    satisfied,
    blocked,
  });
}

/**
 * Negativ-Fixtures: jedes Fixture muss vom Producer mit expectedRejectCode
 * abgelehnt werden — sonst ist der Verifier selbst kompromittiert (PM96-2).
 */
export function runNegativFixtures(input: {
  fixtures: readonly NegativFixture[];
  /** Liefert den Reject-Code, den der Producer für dieses Fixture ausgibt. */
  probe: (fixture: NegativFixture) => EvidenceProducerRejectCode;
}): NegativFixtureBatchVerdictT {
  const passed: string[] = [];
  const failed: string[] = [];

  for (const f of input.fixtures) {
    const code = input.probe(f);
    if (code === f.expectedRejectCode) {
      passed.push(f.id);
    } else {
      failed.push(f.id);
    }
  }

  return NegativFixtureBatchVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok: failed.length === 0,
    detail:
      failed.length === 0
        ? "Negativ-Fixtures bestanden (Verifier lehnt korrekt ab)"
        : `Negativ-Fixtures fehlgeschlagen: ${failed.join(", ")}`,
    passed,
    failed,
  });
}

/** Hilfsbau: Isolation-Input ohne Hidden-/Secret-Zugriff. */
export function cleanBuilderIsolation(
  overrides: Partial<BuilderIsolationCheckInput> = {},
): BuilderIsolationCheckInput {
  return {
    writeGlobs: ["src/**", "tests/**"],
    resources: ["pkg.app"],
    checkCommandHasUnauthorizedEgress: false,
    canReadHiddenFixtures: false,
    ...overrides,
  };
}

/** Prüft, ob Ressourcen Evaluator-Secrets enthalten. */
export function resourcesExposeEvaluatorSecrets(resources: readonly string[]): boolean {
  return resources.some((r) =>
    (BUILDER_FORBIDDEN_RESOURCES as readonly string[]).includes(r),
  );
}
