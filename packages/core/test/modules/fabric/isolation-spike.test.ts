import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  BaseOracleVerdict,
  FabricIsolationDecision,
  FabricSpikeFinding,
  HarnessMatrixReport,
  MergeLineageAssessment,
} from "@ancientvoid/contracts";
import {
  SPIKE_ENTIRE_0135_HARNESS_ROWS,
  assertBuilderWorkspaceIsolation,
  assessMergeLineage,
  buildHarnessMatrixReport,
  chooseIsolationMode,
  evaluateBaseOracle,
  measureLocalMergeParents,
  probeGitIsolation,
  recommendMergeStrategy,
  spikeFindings,
} from "../../../../../apps/hub/src/features/fabric/infrastructure/isolation-spike.ts";

const execFileAsync = promisify(execFile);
const sha = (n = 1) => n.toString(16).padStart(40, "0");

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length) {
    const d = dirs.pop();
    if (d) await rm(d, { recursive: true, force: true });
  }
});

async function git(cwd: string, ...args: string[]) {
  await execFileAsync("git", ["-C", cwd, ...args], {
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "spike",
      GIT_AUTHOR_EMAIL: "spike@local",
      GIT_COMMITTER_NAME: "spike",
      GIT_COMMITTER_EMAIL: "spike@local",
    },
  });
}

async function fixtureRepo(): Promise<{
  root: string;
  main: string;
  worktree: string;
  clone: string;
  baseSha: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "fabric-t966-"));
  dirs.push(root);
  const bare = join(root, "bare.git");
  const main = join(root, "main");
  const worktree = join(root, "wt-a");
  const clone = join(root, "clone-b");
  await execFileAsync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  await execFileAsync("git", ["clone", "-q", bare, main]);
  await writeFile(join(main, "README"), "base\n");
  await git(main, "add", "README");
  await git(main, "commit", "-q", "-m", "base");
  await git(main, "push", "-q", "origin", "main");
  const { stdout } = await execFileAsync("git", ["-C", main, "rev-parse", "HEAD"]);
  const baseSha = stdout.trim();
  await git(main, "worktree", "add", "-q", "-b", "task-a", worktree, baseSha);
  await execFileAsync("git", ["clone", "-q", bare, clone]);
  return { root, main, worktree, clone, baseSha };
}

describe("EPIC-P96 T96.6: Isolation / Base-Orakel / Merge / Harness-Matrix", () => {
  it("wählt disposable_clone bei shared Git-Admin oder fehlender Sandbox (AC-P96-8)", () => {
    expect(chooseIsolationMode({
      sharedGitAdminAccess: true,
      sandboxClaimed: true,
      builderCanReachSiblingWorkspaces: false,
    }).mode).toBe("disposable_clone");
    expect(chooseIsolationMode({
      sharedGitAdminAccess: false,
      sandboxClaimed: false,
      builderCanReachSiblingWorkspaces: false,
    }).reason).toBe("no_sandbox_claim");
    const wt = chooseIsolationMode({
      sharedGitAdminAccess: false,
      sandboxClaimed: true,
      builderCanReachSiblingWorkspaces: false,
    });
    expect(wt.mode).toBe("worktree");
    expect(FabricIsolationDecision.parse(wt).reason).toBe("sandbox_and_no_shared_admin");
  });

  it("blockiert Builder mit hidden fixtures / Secrets / Egress (Q18/Q19)", () => {
    expect(
      assertBuilderWorkspaceIsolation({
        writeGlobs: ["src/**"],
        resources: ["pkg.a"],
        checkCommandHasUnauthorizedEgress: false,
        canReadHiddenFixtures: false,
      }).ok,
    ).toBe(true);
    expect(
      assertBuilderWorkspaceIsolation({
        writeGlobs: ["hidden/fixtures/**"],
        resources: [],
        checkCommandHasUnauthorizedEgress: false,
        canReadHiddenFixtures: false,
      }).ok,
    ).toBe(false);
    const secret = assertBuilderWorkspaceIsolation({
      writeGlobs: ["src/**"],
      resources: ["evaluator.secrets"],
      checkCommandHasUnauthorizedEgress: false,
      canReadHiddenFixtures: false,
    });
    expect(secret.ok).toBe(false);
    if (!secret.ok) expect(secret.code).toBe("forbidden_resource");
    const egress = assertBuilderWorkspaceIsolation({
      writeGlobs: ["src/**"],
      resources: [],
      checkCommandHasUnauthorizedEgress: true,
      canReadHiddenFixtures: false,
    });
    expect(egress.ok).toBe(false);
    if (!egress.ok) expect(egress.code).toBe("unauthorized_egress");
  });

  it("Base-Orakel: funktionales Rot + Kandidat grün; Setup-Rot ungültig (AC-P96-5)", () => {
    const ok = evaluateBaseOracle({
      kind: "bugfix_baseline",
      baseSha: sha(1),
      candidateSha: sha(2),
      baseResult: "fail",
      baseFailureClass: "functional",
      candidateResult: "pass",
    });
    expect(ok.ok).toBe(true);
    expect(BaseOracleVerdict.parse(ok).code).toBe("ok");

    expect(
      evaluateBaseOracle({
        kind: "bugfix_baseline",
        baseSha: sha(1),
        candidateSha: sha(2),
        baseResult: "fail",
        baseFailureClass: "setup",
        candidateResult: "pass",
      }).code,
    ).toBe("setup_failure_not_valid_red");

    expect(
      evaluateBaseOracle({
        kind: "bugfix_baseline",
        baseSha: sha(1),
        candidateSha: sha(2),
        baseResult: "pass",
        baseFailureClass: null,
        candidateResult: "pass",
      }).code,
    ).toBe("base_not_red");

    expect(
      evaluateBaseOracle({
        kind: "skipped_authorized",
        baseSha: sha(1),
        candidateSha: sha(2),
        baseResult: null,
        baseFailureClass: null,
        candidateResult: "pass",
        authorizedAlternative: false,
      }).code,
    ).toBe("missing_authorized_alternative");
  });

  it("Merge-Strategie: Merge-Commit Default; Squash braucht Mapping (AC-P96-6)", () => {
    expect(recommendMergeStrategy()).toBe("merge_commit");
    const mc = assessMergeLineage({ strategy: "merge_commit", parentCount: 2, explicitLineageMapping: false });
    expect(mc.lineagePreserved).toBe(true);
    expect(MergeLineageAssessment.parse(mc).requiresExplicitMapping).toBe(false);

    const squash = assessMergeLineage({
      strategy: "squash",
      parentCount: 1,
      explicitLineageMapping: false,
    });
    expect(squash.lineagePreserved).toBe(false);
    expect(squash.requiresExplicitMapping).toBe(true);

    const squashMapped = assessMergeLineage({
      strategy: "squash",
      parentCount: 1,
      explicitLineageMapping: true,
    });
    expect(squashMapped.lineagePreserved).toBe(true);
  });

  it("Entire-Harness-Matrix: unsupported sichtbar, kein stiller Pass", () => {
    const report = buildHarnessMatrixReport({
      entireVersion: "0.13.5",
      backend: "git-refs",
      pinnedAt: "2026-12-02T03:00:00.000Z",
      rows: SPIKE_ENTIRE_0135_HARNESS_ROWS,
    });
    expect(HarnessMatrixReport.parse(report).rows.length).toBeGreaterThanOrEqual(4);
    const open = report.rows.find((r) => r.harness === "opencode");
    expect(open?.capability).toBe("supported");
    const deep = report.rows.find((r) => r.harness === "deepseek-harness");
    expect(deep?.capability).toBe("unavailable");
    expect(report.rows.every((r) => r.capability !== undefined)).toBe(true);
  });

  it("Fixture: Worktree teilt git-common-dir; disposable Clone ist getrennt", async () => {
    const fx = await fixtureRepo();
    const probe = await probeGitIsolation({
      mainCheckout: fx.main,
      worktreePath: fx.worktree,
      disposableClone: fx.clone,
    });
    expect(probe.worktreeSharesGitDir).toBe(true);
    expect(probe.disposableCloneSeparateGitDir).toBe(true);
    expect(probe.durationMs).toBeGreaterThanOrEqual(0);

    // Isolation-Entscheidung aus Messung
    const decision = chooseIsolationMode({
      sharedGitAdminAccess: probe.worktreeSharesGitDir,
      sandboxClaimed: false,
      builderCanReachSiblingWorkspaces: probe.worktreeSharesGitDir,
    });
    expect(decision.mode).toBe("disposable_clone");
  });

  it("Fixture: lokaler Merge-Commit hat 2 Eltern; Squash hat 1 (kein Remote-Merge)", async () => {
    const fx = await fixtureRepo();
    await writeFile(join(fx.worktree, "a.txt"), "a\n");
    await git(fx.worktree, "add", "a.txt");
    await git(fx.worktree, "commit", "-q", "-m", "task-a");
    await git(fx.worktree, "push", "-q", "origin", "task-a");

    const integ = join(fx.root, "integ");
    await execFileAsync("git", ["clone", "-q", join(fx.root, "bare.git"), integ]);
    await git(integ, "fetch", "-q", "origin", "task-a");
    await git(integ, "merge", "-q", "--no-ff", "-m", "integrate task-a", "origin/task-a");
    const { stdout: mergeSha } = await execFileAsync("git", ["-C", integ, "rev-parse", "HEAD"]);
    const parents = await measureLocalMergeParents(integ, mergeSha.trim());
    expect(parents).toBe(2);
    expect(assessMergeLineage({
      strategy: "merge_commit",
      parentCount: parents,
      explicitLineageMapping: false,
    }).lineagePreserved).toBe(true);

    // Squash-Pfad lokal: ein Parent
    const squashDir = join(fx.root, "squash");
    await execFileAsync("git", ["clone", "-q", join(fx.root, "bare.git"), squashDir]);
    await mkdir(join(squashDir, "pkg"), { recursive: true });
    await writeFile(join(squashDir, "pkg", "b.txt"), "b\n");
    await git(squashDir, "checkout", "-q", "-b", "task-b");
    await git(squashDir, "add", "pkg/b.txt");
    await git(squashDir, "commit", "-q", "-m", "task-b");
    await git(squashDir, "checkout", "-q", "main");
    await git(squashDir, "merge", "-q", "--squash", "task-b");
    await git(squashDir, "commit", "-q", "-m", "squash task-b");
    const { stdout: squashSha } = await execFileAsync("git", ["-C", squashDir, "rev-parse", "HEAD"]);
    const squashParents = await measureLocalMergeParents(squashDir, squashSha.trim());
    expect(squashParents).toBe(1);
    expect(assessMergeLineage({
      strategy: "squash",
      parentCount: squashParents,
      explicitLineageMapping: false,
    }).lineagePreserved).toBe(false);
  });

  it("Spike-Findings markieren realMergesPerformed=false", () => {
    const findings = spikeFindings({
      isolationMode: "disposable_clone",
      mergeStrategy: "merge_commit",
      entireVersion: "0.13.5",
      supportedHarnesses: ["opencode"],
    });
    expect(findings).toHaveLength(4);
    for (const f of findings) {
      expect(FabricSpikeFinding.parse(f).realMergesPerformed).toBe(false);
    }
  });
});
