import { describe, expect, it } from "vitest";
import { GitLabApiError } from "../../../src/features/forge/application/gitlab-client.ts";
import type { GlabRunner } from "../../../src/features/forge/application/gitlab-client.ts";
import { ForgeReadError } from "../../../src/features/forge/application/pull-requests.ts";
import { classifyGh, createGhRunner, githubPrReader, mapGhChecks } from "../../../src/features/forge/infrastructure/github-pr-reader.ts";
import { gitlabPrReader, mapPipelineCi } from "../../../src/features/forge/infrastructure/gitlab-pr-reader.ts";

/** EPIC-P123 T123.3 / ADR-0163: die Leser mit Attrappen-Läufern — kein Netz, kein `gh`, kein `glab`. */

function answering(routes: Record<string, unknown>): { run: GlabRunner; argv: string[][] } {
  const argv: string[][] = [];
  const run: GlabRunner = async (args) => {
    argv.push(args);
    const key = args.join(" ").split("?")[0]!;
    if (!(key in routes)) throw new Error(`unerwarteter Abruf: ${args.join(" ")}`);
    return { stdout: JSON.stringify(routes[key]), stderr: "" };
  };
  return { run, argv };
}

describe("GitHub-Leser", () => {
  it("liest am Kopfzweig in reinem argv und bildet Zustand und Checks ab", async () => {
    const { run, argv } = answering({
      "pr list --repo team/proj --head feat/x y --state all --limit 20 --json number,title,state,updatedAt,mergedAt,statusCheckRollup": [
        { number: 1, title: "alt", state: "CLOSED", updatedAt: "2026-12-01T00:00:00Z", mergedAt: null, statusCheckRollup: [] },
        { number: 2, title: "offen", state: "OPEN", updatedAt: "2026-12-02T00:00:00Z", mergedAt: null, statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }, { __typename: "StatusContext", state: "SUCCESS", context: "ci" }] },
        { number: 3, title: "gemergt", state: "MERGED", updatedAt: "2026-12-03T00:00:00Z", mergedAt: "2026-12-03T00:00:00Z", statusCheckRollup: [{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" }] },
        { number: 4, title: "x".repeat(400), state: "OPEN", updatedAt: "2026-12-04T00:00:00Z", mergedAt: null, statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }, { __typename: "CheckRun", status: "QUEUED", conclusion: "" }] },
      ],
    });
    const rows = await githubPrReader(run).read({ projectPath: "team/proj", branch: "feat/x y" });
    expect(argv).toEqual([["pr", "list", "--repo", "team/proj", "--head", "feat/x y", "--state", "all", "--limit", "20", "--json", "number,title,state,updatedAt,mergedAt,statusCheckRollup"]]);
    expect(rows).toEqual([
      { number: 1, title: "alt", open: false, merged: false, updatedAt: "2026-12-01T00:00:00Z", ci: null },
      { number: 2, title: "offen", open: true, merged: false, updatedAt: "2026-12-02T00:00:00Z", ci: "green" },
      { number: 3, title: "gemergt", open: false, merged: true, updatedAt: "2026-12-03T00:00:00Z", ci: "pending" },
      { number: 4, title: "x".repeat(200), open: true, merged: false, updatedAt: "2026-12-04T00:00:00Z", ci: "red" },
    ]);
  });

  it("ein roter Check schlägt einen laufenden, ohne Checks bleibt die Lage offen", () => {
    const check = (status: string, conclusion: string) => ({ status, conclusion });
    expect(mapGhChecks([check("COMPLETED", "SKIPPED"), check("COMPLETED", "NEUTRAL"), check("COMPLETED", "SUCCESS")])).toBe("green");
    expect(mapGhChecks([check("PENDING", "")])).toBe("pending");
    expect(mapGhChecks([check("COMPLETED", "TIMED_OUT"), check("QUEUED", "")])).toBe("red");
    expect(mapGhChecks([])).toBeNull();
    expect(mapGhChecks(undefined)).toBeNull();
  });

  it("Fehlerklassen: Drossel, Zeitlimit, Netz, Zugang, Werkzeug fehlt, sonst gescheitert", async () => {
    const failing = (err: unknown) => async () => { throw err; };
    const killed = Object.assign(new Error("Command failed"), { killed: true, code: null, stderr: "" });
    expect(classifyGh(new Error("x"), "HTTP 429: rate limit", 1)).toBe("rate-limited");
    expect(classifyGh(killed, "", null)).toBe("timeout");
    expect(classifyGh(new Error("a"), "dial tcp: connection refused", 1)).toBe("offline");
    expect(classifyGh(Object.assign(new Error("a"), { code: "ENOTFOUND" }), "", "ENOTFOUND")).toBe("offline");
    expect(classifyGh(new Error("a"), "401 Bad credentials", 1)).toBe("no-credentials");
    expect(classifyGh(new Error("a"), "", 4)).toBe("no-credentials");
    expect(classifyGh(new Error("spawn gh ENOENT"), "", "ENOENT")).toBe("no-credentials");
    expect(classifyGh(new Error("a"), "irgendwas", 1)).toBe("failed");
    const read = githubPrReader(failing(killed));
    await expect(read.read({ projectPath: "team/proj", branch: "b" })).rejects.toMatchObject({ kind: "timeout" });
    await expect(githubPrReader(failing(new Error("ohne Klasse"))).read({ projectPath: "team/proj", branch: "b" })).rejects.toBeInstanceOf(ForgeReadError);
    await expect(githubPrReader(async () => ({ stdout: "kein json", stderr: "" })).read({ projectPath: "team/proj", branch: "b" })).rejects.toMatchObject({ kind: "failed" });
    // Der echte Prozessweg: ein Scheitern und ein fehlendes Werkzeug tragen ihre Klasse.
    await expect(createGhRunner("false")(["pr", "list"])).rejects.toMatchObject({ kind: "failed" });
    await expect(createGhRunner("/nicht-vorhanden/gh")(["pr", "list"])).rejects.toMatchObject({ kind: "no-credentials" });
  });
});

describe("GitLab-Leser", () => {
  it("liest am Quellzweig über den glab-Weg: Projekt, MRs, Pipelines je MR", async () => {
    const mr = (iid: number, state: string) => ({ iid, title: `MR ${iid}`, state, source_branch: "feat/x", target_branch: "main", sha: "abc", web_url: `https://gitlab.com/team/proj/-/merge_requests/${iid}`, updated_at: `2026-12-0${iid}T00:00:00Z`, references: { full: `team/proj!${iid}` } });
    const statuses = ["success", "running", "failed"];
    const argv: string[][] = [];
    const glab: GlabRunner = async (args) => {
      argv.push(args);
      const path = args.join(" ");
      if (path === "projects/team%2Fproj") return { stdout: JSON.stringify({ id: 42, path_with_namespace: "team/proj", web_url: "https://gitlab.com/team/proj" }), stderr: "" };
      if (path === "projects/42/merge_requests?per_page=20&page=1&state=all&source_branch=feat%2Fx") return { stdout: JSON.stringify([mr(1, "closed"), mr(2, "opened"), mr(3, "merged")]), stderr: "" };
      if (path === "projects/42/pipelines?per_page=20&page=1&ref=feat%2Fx") return { stdout: JSON.stringify(statuses.splice(0, 1).map((status) => ({ id: argv.length, status }))), stderr: "" };
      throw new Error(`unerwarteter Abruf: ${path}`);
    };
    const rows = await gitlabPrReader(glab, "gitlab.com").read({ projectPath: "team/proj", branch: "feat/x" });
    expect(rows).toEqual([
      { number: 1, title: "MR 1", open: false, merged: false, updatedAt: "2026-12-01T00:00:00Z", ci: expect.stringMatching(/^(green|pending|red)$/) },
      { number: 2, title: "MR 2", open: true, merged: false, updatedAt: "2026-12-02T00:00:00Z", ci: expect.stringMatching(/^(green|pending|red)$/) },
      { number: 3, title: "MR 3", open: false, merged: true, updatedAt: "2026-12-03T00:00:00Z", ci: expect.stringMatching(/^(green|pending|red)$/) },
    ]);
    expect(new Set(rows.map((row) => row.ci))).toEqual(new Set(["green", "pending", "red"]));
    expect(argv).toHaveLength(5);
  });

  it("CI-Abbildung und Fehlerklassen aus dem glab-Weg", async () => {
    expect(["success", "skipped", "pending", "manual", "failed", "canceled"].map(mapPipelineCi)).toEqual(["green", "green", "pending", "pending", "red", "red"]);
    const read = (err: unknown) => gitlabPrReader(async () => { throw err; }, "gitlab.com").read({ projectPath: "team/proj", branch: "b" });
    await expect(read(new GitLabApiError("rate_limit", "p", "429"))).rejects.toMatchObject({ kind: "rate-limited" });
    await expect(read(new GitLabApiError("network", "p", "tcp"))).rejects.toMatchObject({ kind: "offline" });
    await expect(read(new GitLabApiError("auth", "p", "401"))).rejects.toMatchObject({ kind: "no-credentials" });
    await expect(read(new GitLabApiError("missing", "p", "enoent"))).rejects.toMatchObject({ kind: "no-credentials" });
    await expect(read(new GitLabApiError("http", "p", "killed", null, true))).rejects.toMatchObject({ kind: "timeout" });
    await expect(read(new GitLabApiError("parse", "p", "json"))).rejects.toMatchObject({ kind: "failed" });
  });
});
