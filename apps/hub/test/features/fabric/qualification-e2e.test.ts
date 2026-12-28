import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { QualificationE2EReport, type QualificationE2EReport as QualificationE2EReportT } from "@ancientvoid/contracts";
import {
  formatQualificationE2EReportMarkdown,
  runQualificationE2E,
} from "./support/qualification-e2e.ts";
import { isSyntheticGitSha } from "./support/qualification-fixture.ts";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) {
    const d = dirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

function realWorktreeSha(): string {
  return execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: join(import.meta.dirname, "../../../../.."),
    encoding: "utf8",
  }).trim();
}

describe("EPIC-P96 T96.12: Reale Qualifikations-E2E (Git+Build/Test)", () => {
  // Ein Lauf über alle Szenarien; beide Fälle lesen denselben Bericht.
  let report: QualificationE2EReportT;
  let worktreeBaseSha: string;
  beforeAll(() => {
    const storeRoot = mkdtempSync(join(tmpdir(), "fabric-t9612-"));
    dirs.push(storeRoot);
    worktreeBaseSha = realWorktreeSha();
    report = runQualificationE2E({
      worktreeBaseSha,
      storeRoot,
      seed: 12,
      projectLabel: "T96.12 vitest",
    });
  }, 60_000); // BUG-0441: ein Lauf mit Git und Bau — die 15 s des Satzes reichten unter Last nicht

  it("Pflichtmatrix: echte SHAs, Feature+Fabric≥3, Cancel/Shadow, Worker 1/2/4, Autonomie 0", () => {
    expect(isSyntheticGitSha(worktreeBaseSha)).toBe(false);
    expect(QualificationE2EReport.parse(report).ok).toBe(true);
    expect(report.ok).toBe(true);
    expect(report.note ?? "").toMatch(/reale Git-SHAs/);

    const byId = Object.fromEntries(report.scenarios.map((s) => [s.id, s]));
    expect(byId["scn-feature-single"]?.status).toBe("completed");
    expect(byId["scn-feature-single"]?.finalSha).toMatch(/^[0-9a-f]{40}$/);
    expect(isSyntheticGitSha(byId["scn-feature-single"]!.baseSha)).toBe(false);
    expect(isSyntheticGitSha(byId["scn-feature-single"]!.finalSha!)).toBe(false);

    expect(byId["scn-bugfix"]?.status).toBe("completed");
    expect(isSyntheticGitSha(byId["scn-bugfix"]!.baseSha)).toBe(false);

    expect(byId["scn-greenfield-3"]?.status).toBe("completed");
    expect(byId["scn-greenfield-3"]?.costs.packageCount).toBeGreaterThanOrEqual(3);
    expect(isSyntheticGitSha(byId["scn-greenfield-3"]!.finalSha!)).toBe(false);

    expect(byId["scn-brownfield-2"]?.status).toBe("completed");
    expect(byId["scn-cancel"]?.status).toBe("cancelled");
    expect(byId["scn-cancel"]?.finalSha).toBeNull();
    expect(byId["scn-shadow"]?.status).toBe("shadowed");
    expect(byId["scn-shadow"]?.finalSha).toBeNull();
    expect(byId["scn-controlled-fail"]?.status).toBe("blocked");
    expect(byId["scn-crash-restart"]?.status).toBe("completed");

    const w1 = byId["scn-workers-1"]!;
    const w2 = byId["scn-workers-2"]!;
    const w4 = byId["scn-workers-4"]!;
    expect(w1.status).toBe("completed");
    expect(w2.status).toBe("completed");
    expect(w4.status).toBe("completed");
    expect(w4.costs.criticalPathTicks).toBeLessThanOrEqual(w2.costs.criticalPathTicks);
    expect(w2.costs.criticalPathTicks).toBeLessThanOrEqual(w1.costs.criticalPathTicks);

    expect(report.scenarios.every((s) => s.costs.humanInterventions === 0)).toBe(true);
    expect(report.scenarios.every((s) => !isSyntheticGitSha(s.baseSha))).toBe(true);
    expect(report.coveredAc).toHaveLength(13);
    expect(report.coveredQ).toEqual(expect.arrayContaining(["Q01", "Q16", "Q17", "Q20", "Q22", "Q24", "Q25"]));
    expect(byId["scn-ac-attest-10-12-13"]?.status).toBe("blocked");
  });

  it("Markdown-Bericht enthält echte SHA/REQ/Kosten und Worker-Vergleich", () => {
    const md = formatQualificationE2EReportMarkdown(report);
    expect(md).toContain("T96.12 Qualifikations-E2E-Bericht");
    expect(md).toContain(report.worktreeBaseSha);
    expect(md).toContain("scn-workers-1");
    expect(md).toContain("scn-workers-4");
    expect(md).toContain("criticalPath=");
    expect(md).toMatch(/REQ-/);
    expect(md).toContain("qualification-fixture.ts");
    expect(md).not.toMatch(/`0{8}…`/);
  });
});
