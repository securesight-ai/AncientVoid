import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { QualificationE2EReport } from "@ancientvoid/contracts";
import {
  formatQualificationE2EReportMarkdown,
  runQualificationE2E,
} from "../../../src/modules/fabric/index.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) {
    const d = dirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe("EPIC-P96 T96.12: Qualifikations-E2E (Feature/Bugfix/Greenfield/Brownfield/Crash/Cancel/Shadow/Worker)", () => {
  it("Pflichtmatrix: Single Feature + Fabric≥3, Cancel/Shadow, Worker 1/2/4, Autonomie 0", () => {
    const storeRoot = mkdtempSync(join(tmpdir(), "fabric-t9612-"));
    dirs.push(storeRoot);
    const report = runQualificationE2E({
      worktreeBaseSha: sha(0x96),
      storeRoot,
      seed: 12,
      projectLabel: "T96.12 vitest",
    });
    expect(QualificationE2EReport.parse(report).ok).toBe(true);
    expect(report.ok).toBe(true);

    const byId = Object.fromEntries(report.scenarios.map((s) => [s.id, s]));
    expect(byId["scn-feature-single"]?.status).toBe("completed");
    expect(byId["scn-feature-single"]?.finalSha).toMatch(/^[0-9a-f]{40}$/);
    expect(byId["scn-bugfix"]?.status).toBe("completed");
    expect(byId["scn-greenfield-3"]?.status).toBe("completed");
    expect(byId["scn-greenfield-3"]?.costs.packageCount).toBeGreaterThanOrEqual(3);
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
    expect(report.coveredAc).toEqual(
      expect.arrayContaining([
        "AC-P96-1",
        "AC-P96-7",
        "AC-P96-9",
        "AC-P96-10",
        "AC-P96-12",
        "AC-P96-13",
      ]),
    );
    expect(report.coveredAc).toHaveLength(13);
    expect(report.coveredQ).toEqual(expect.arrayContaining(["Q01", "Q16", "Q17", "Q20", "Q22", "Q24", "Q25"]));
    expect(byId["scn-ac-attest-10-12-13"]?.status).toBe("blocked");
  });

  it("Markdown-Bericht enthält SHA/REQ/Kosten und Worker-Vergleich", () => {
    const report = runQualificationE2E({
      worktreeBaseSha: sha(1),
      seed: 1,
    });
    const md = formatQualificationE2EReportMarkdown(report);
    expect(md).toContain("T96.12 Qualifikations-E2E-Bericht");
    expect(md).toContain(report.worktreeBaseSha);
    expect(md).toContain("scn-workers-1");
    expect(md).toContain("scn-workers-4");
    expect(md).toContain("criticalPath=");
    expect(md).toMatch(/REQ-/);
  });
});
