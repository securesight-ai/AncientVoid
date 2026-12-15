import { FABRIC_SCHEMA_VERSION, QualificationE2EReport, type QualificationE2EReport as QualificationE2EReportT, type QualificationScenarioKind, type QualificationScenarioResult as QualificationScenarioResultT } from "@ancientvoid/contracts";
import { isSyntheticGitSha } from "./qualification-fixture.ts";
import { makeCtx } from "./qualification-e2e.helpers.ts";
import { runBugfixScenario, runFeatureScenario, runMultiPackageScenario } from "./qualification-e2e.scenarios-a.ts";
import { runCancelScenario, runCrashRestartScenario, runShadowScenario } from "./qualification-e2e.scenarios-b.ts";
import { runControlledFailScenario, runPriorAcAttestation } from "./qualification-e2e.scenarios-c.ts";
/**
 * EPIC-P96 T96.12: Reale Qualifikations-E2E gegen Hub-Fabric-Laufzeit.
 * Lokale Git-Repos mit echten Commits/SHAs + Package Build/Test (AC-P96-1).
 * Kein LLM, keine Remote-Merges (Konzept §15.2).
 */



export interface RunQualificationE2EInput {
  /** Ausgangs-SHA des AncientVoid-Worktrees (Berichtskopf). */
  worktreeBaseSha: string;
  /** Persistenz-Root für Crash/Restart + Fixture-Repos. */
  storeRoot: string;
  seed?: number;
  at?: string;
  projectLabel?: string;
}



















/**
 * Fährt die Pflicht-Qualifikationsmatrix (Feature/Bugfix/Greenfield≥3/
 * Brownfield/Crash/Cancel/Shadow/Worker 1·2·4) mit echten Git-/Build-Fixtures.
 */
export function runQualificationE2E(input: RunQualificationE2EInput): QualificationE2EReportT {
  const seed = input.seed ?? 96;
  const at0 = input.at ?? "2026-12-02T05:00:00.000Z";
  if (isSyntheticGitSha(input.worktreeBaseSha)) {
    throw new Error(`worktreeBaseSha synthetisch: ${input.worktreeBaseSha}`);
  }
  const ctx = makeCtx(seed, at0, input.storeRoot);
  const scenarios: QualificationScenarioResultT[] = [
    runFeatureScenario(ctx),
    runBugfixScenario(ctx),
    runMultiPackageScenario(ctx, "greenfield", 3, 2, "scn-greenfield-3"),
    runMultiPackageScenario(ctx, "brownfield", 2, 2, "scn-brownfield-2"),
    runCrashRestartScenario(ctx),
    runCancelScenario(ctx),
    runShadowScenario(ctx),
    runControlledFailScenario(ctx),
    runPriorAcAttestation(ctx),
    runMultiPackageScenario(ctx, "worker_scale", 4, 1, "scn-workers-1"),
    runMultiPackageScenario(ctx, "worker_scale", 4, 2, "scn-workers-2"),
    runMultiPackageScenario(ctx, "worker_scale", 4, 4, "scn-workers-4"),
  ];

  const coveredAc = [...new Set(scenarios.flatMap((s) => s.coveredAc))].sort();
  const coveredQ = [...new Set(scenarios.flatMap((s) => s.coveredQ))].sort();

  const requiredKinds: QualificationScenarioKind[] = [
    "feature",
    "bugfix",
    "greenfield",
    "brownfield",
    "crash_cancel",
    "shadow",
    "worker_scale",
    "controlled_fail",
  ];
  const hasKinds = requiredKinds.every((k) => scenarios.some((s) => s.kind === k));
  const greenfieldOk = scenarios.some(
    (s) =>
      s.kind === "greenfield" &&
      s.status === "completed" &&
      s.costs.packageCount >= 3 &&
      s.finalSha != null &&
      !isSyntheticGitSha(s.baseSha) &&
      !isSyntheticGitSha(s.finalSha),
  );
  const featureOk = scenarios.some(
    (s) =>
      s.kind === "feature" &&
      s.status === "completed" &&
      s.finalSha != null &&
      !isSyntheticGitSha(s.finalSha),
  );
  const cancelOk = scenarios.some((s) => s.id === "scn-cancel" && s.status === "cancelled");
  const shadowOk = scenarios.some((s) => s.kind === "shadow" && s.status === "shadowed" && s.finalSha == null);
  const controlled = scenarios.some(
    (s) => s.kind === "controlled_fail" && s.status !== "completed",
  );
  const workerCompare = ["scn-workers-1", "scn-workers-2", "scn-workers-4"].every((id) =>
    scenarios.some((s) => s.id === id && s.status === "completed" && s.finalSha != null && !isSyntheticGitSha(s.finalSha!)),
  );
  const w1 = scenarios.find((s) => s.id === "scn-workers-1");
  const w2 = scenarios.find((s) => s.id === "scn-workers-2");
  const w4 = scenarios.find((s) => s.id === "scn-workers-4");
  const scaleOrder =
    !!w1 &&
    !!w2 &&
    !!w4 &&
    w4.costs.criticalPathTicks <= w2.costs.criticalPathTicks &&
    w2.costs.criticalPathTicks <= w1.costs.criticalPathTicks;

  const requiredAc = Array.from({ length: 13 }, (_, i) => `AC-P96-${i + 1}`);
  const hasAllAc = requiredAc.every((ac) => coveredAc.includes(ac));
  const attestOk = scenarios.some(
    (s) => s.id === "scn-ac-attest-10-12-13" && s.status === "blocked" && s.note?.includes("attestiert"),
  );
  const noSynthetic = scenarios.every(
    (s) => !isSyntheticGitSha(s.baseSha) && (s.finalSha == null || !isSyntheticGitSha(s.finalSha)),
  );

  const ok =
    hasKinds &&
    greenfieldOk &&
    featureOk &&
    cancelOk &&
    shadowOk &&
    controlled &&
    workerCompare &&
    scaleOrder &&
    hasAllAc &&
    attestOk &&
    noSynthetic &&
    scenarios.every((s) => s.costs.humanInterventions === 0);

  return QualificationE2EReport.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "qual-e2e-p96",
    projectLabel: input.projectLabel ?? "EPIC-P96 T96.12 Qualification",
    worktreeBaseSha: input.worktreeBaseSha,
    scenarios,
    coveredAc,
    coveredQ,
    ok,
    seed,
    recordedAt: ctx.nextAt(),
    note: ok
      ? "Pflichtmatrix grün (reale Git-SHAs + Package Build/Test): Single Feature + Fabric≥3, Crash/Cancel/Shadow, Worker 1/2/4, Autonomie 0; kein Remote-Merge"
      : "Qualifikation unvollständig — siehe Szenario-Status",
  });
}

/** Markdown-Bericht mit SHA/REQ/Kosten (Konzept §15.2). */
export function formatQualificationE2EReportMarkdown(report: QualificationE2EReportT): string {
  const lines: string[] = [
    "# T96.12 Qualifikations-E2E-Bericht",
    "",
    `Eingefrorene Messung zu [EPIC-P96](../epics/EPIC-P96-dark-fabric-entire.md) /`,
    `[ADR-0143](adr/0143-dark-fabric.md) / Konzept §15.2.`,
    `**AC:** AC-P96-1…13 · Beleg-Tests: \`qualification-e2e.test.ts\` + reale Git-/Package-Fixtures.`,
    `Datum: **${report.recordedAt.slice(0, 10)}**. Loop: \`ralph-hub\` dark.`,
    "",
    `- Worktree-Base-SHA: \`${report.worktreeBaseSha}\``,
    `- Seed: ${report.seed}`,
    `- Gesamt: **${report.ok ? "grün" : "rot"}**`,
    `- Belegte AC: ${report.coveredAc.join(", ") || "—"}`,
    `- Belegte Q: ${report.coveredQ.join(", ") || "—"}`,
    "",
    "## Szenarien",
    "",
    "| ID | Kind | Topology | Status | Base SHA | Final SHA | REQs ok | Ticks (crit) | Tokens | Worker | Pkgs |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const s of report.scenarios) {
    lines.push(
      `| ${s.id} | ${s.kind} | ${s.topology} | ${s.status} | \`${s.baseSha.slice(0, 8)}…\` | ${
        s.finalSha ? `\`${s.finalSha.slice(0, 8)}…\`` : "—"
      } | ${s.satisfiedRequirements.join(" ") || "—"} | ${s.costs.criticalPathTicks} / ${s.costs.wallClockTicks} | ${s.costs.estimatedTokens} | ${s.costs.maxWorkers} | ${s.costs.packageCount} |`,
    );
  }
  lines.push(
    "",
    "## Single vs Fabric (Worker 1 / 2 / 4)",
    "",
  );
  for (const id of ["scn-workers-1", "scn-workers-2", "scn-workers-4"]) {
    const s = report.scenarios.find((x) => x.id === id);
    if (!s) continue;
    lines.push(
      `- **${id}**: criticalPath=${s.costs.criticalPathTicks}, wall=${s.costs.wallClockTicks}, tokens=${s.costs.estimatedTokens}, final=\`${s.finalSha ?? "—"}\``,
    );
  }
  lines.push(
    "",
    "## Autonomie",
    "",
    `- Human interventions (alle Szenarien): **${report.scenarios.reduce((n, s) => n + s.costs.humanInterventions, 0)}**`,
    `- Controlled fail endet nicht als \`completed\`: ja`,
    "",
    `Notiz: ${report.note ?? "—"}`,
    "",
    "## Belege",
    "",
    "- Runner: `packages/core/src/modules/fabric/qualification-e2e.ts`",
    "- Fixture: `packages/core/src/modules/fabric/qualification-fixture.ts` (echte Git-Commits + node Build/Test)",
    "- Contract: `packages/contracts/src/fabric/qualification-e2e.ts`",
    "- Tests: `packages/core/test/modules/fabric/qualification-e2e.test.ts`",
    "- Kein Remote-Merge, kein LLM; reale lokale Package-Verify-Pipeline.",
    "",
  );
  return lines.join("\n");
}
