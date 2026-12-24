import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PULL_REQUEST_NOT_MEASURED, WORK_STATE_NOT_MEASURED, type SessionRecord, type WorkState } from "@ancientvoid/contracts";
import { disabled } from "../../src/composition/disabled/unavailable.ts";
import { wirePullRequests } from "../../src/composition/pull-requests.ts";
import { wireWorkspace } from "../../src/composition/workspace.ts";
import { ForgeService } from "../../src/features/forge/infrastructure/forge-service.ts";
import { parseRemoteUrl } from "../../src/features/forge/infrastructure/git.ts";
import type { ForgeGit, ForgeServiceApi } from "../../src/features/forge/application/ports.ts";
import type { SessionsApi } from "../../src/features/sessions/application/api.ts";

/** EPIC-P123 T123.3 / ADR-0163: was gemessen wird, entscheidet die Arbeitskopie und der Arbeitsstand — nichts ist je je Projekt konfiguriert. */

const MEASURED: WorkState = { outcome: "measured", reason: null, changedFiles: 0, changedTruncated: false, ahead: 2, behind: 0, base: "main", staleError: null, measuredAt: null };
const ON_MAIN: WorkState = { ...MEASURED, ahead: 0 };
const rec = (id: string, extra: Partial<SessionRecord> = {}) => ({ id, project: `/nowhere/${id}`, status: "idle", archived: false, worktreeSha: null, ...extra }) as unknown as SessionRecord;

interface Opts {
  remotes: Record<string, string | null>;
  branches: Record<string, string | null>;
  workStates?: Record<string, WorkState>;
  /** Statt der festen Tabelle: ein Lookup, das sich mit der Zeit ändert. */
  workStateLookup?: (id: string) => WorkState;
  forge?: ForgeServiceApi;
}

function harness(sessions: SessionRecord[], opts: Opts) {
  const asked: string[] = [];
  const run = async (argv: string[]) => {
    asked.push(argv.join(" "));
    const path = argv.join(" ").split("?")[0]!;
    if (path === "projects/team%2Fproj") return { stdout: JSON.stringify({ id: 42, path_with_namespace: "team/proj" }), stderr: "" };
    if (path === "projects/42/merge_requests") return { stdout: "[]", stderr: "" };
    throw new Error(`unerwarteter Abruf: ${path}`);
  };
  const git: ForgeGit = {
    parseRemoteUrl,
    parseMrUrl: () => { throw new Error("unbenutzt"); },
    remoteUrl: async (workdir) => opts.remotes[workdir] ?? null,
    currentBranch: async (workdir) => opts.branches[workdir] ?? null,
    headSha: async () => null,
    commitsAhead: async () => [],
    remoteBranchSha: async () => null,
    pushBranch: async () => { throw new Error("der Hub schreibt nie am Forge"); },
  };
  const forge = opts.forge ?? new ForgeService({ dataRoot: dir, runner: run });
  const workStates = { get: (id: string) => opts.workStateLookup?.(id) ?? (opts.workStates ?? {})[id] ?? MEASURED, refresh: () => undefined };
  const sampler = wirePullRequests({
    sessions: { list: () => sessions, workdirOf: (id: string) => sessions.find((s) => s.id === id)?.project } as unknown as SessionsApi,
    forge,
    git,
    workStates,
    workspace: wireWorkspace({ mainSync: null }),
    gitlabHost: "gitlab.example",
    githubTokenFile: undefined,
  });
  return { sampler, asked };
}

let dir: string;
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("wirePullRequests (ADR-0163)", () => {
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "wire-pull-requests-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("nur gemessen wird, was einen PR haben kann: eigener Zweig oder eigene Commits, auf einem Zweig, nicht archiviert", async () => {
    const sessions = [rec("eigener-zweig"), rec("auf-main-ohne-commits"), rec("auf-main-mit-commits"), rec("losgeloest"), rec("archiv", { archived: true })];
    const { sampler, asked } = harness(sessions, {
      remotes: { "/nowhere/eigener-zweig": "git@gitlab.com:team/proj.git", "/nowhere/auf-main-ohne-commits": "git@gitlab.com:team/proj.git", "/nowhere/auf-main-mit-commits": "git@gitlab.com:team/proj.git", "/nowhere/losgeloest": "git@gitlab.com:team/proj.git" },
      branches: { "/nowhere/eigener-zweig": "feat/x", "/nowhere/auf-main-ohne-commits": "main", "/nowhere/auf-main-mit-commits": "main", "/nowhere/losgeloest": null },
      workStates: { "auf-main-ohne-commits": ON_MAIN, losgeloest: { ...MEASURED, base: "session-base" } },
    });
    sampler.refresh();
    await vi.waitFor(() => expect(["eigener-zweig", "auf-main-mit-commits"].every((id) => sampler.get(id).outcome === "none")).toBe(true));
    for (let i = 0; i < 5; i++) await settled();
    expect(new Set(asked.map((path) => path.split("?")[0]))).toEqual(new Set(["projects/team%2Fproj", "projects/42/merge_requests"]));
    for (const id of ["archiv", "losgeloest", "auf-main-ohne-commits"]) expect(sampler.get(id), id).toEqual(PULL_REQUEST_NOT_MEASURED);
  });

  it("ohne Remote, unlesbares Remote und anderer Host: unbekannt, Forge nicht angebunden — ohne Abruf", async () => {
    const sessions = [rec("ohne"), rec("unlesbar"), rec("fremd")];
    const { sampler, asked } = harness(sessions, { remotes: { "/nowhere/ohne": null, "/nowhere/unlesbar": "kein remote", "/nowhere/fremd": "git@git.sr.ht/~u/proj.git" }, branches: { "/nowhere/ohne": "feat", "/nowhere/unlesbar": "feat", "/nowhere/fremd": "feat" } });
    sampler.refresh();
    await vi.waitFor(() => expect(sessions.every((s) => sampler.get(s.id).error === "unsupported-host")).toBe(true));
    for (let i = 0; i < 5; i++) await settled();
    expect(asked).toEqual([]);
  });

  it("eine frische Session wartet kurz auf die erste Git-Messung, statt eine ganze Frist auf „unbekannt“ zu stehen (EPIC-P123 T123.5)", async () => {
    let calls = 0;
    const sessions = [rec("frisch")];
    const { sampler, asked } = harness(sessions, {
      remotes: { "/nowhere/frisch": "git@gitlab.com:team/proj.git" },
      branches: { "/nowhere/frisch": "feat/x" },
      // Erster Lesen: noch nicht gemessen; die Git-Messung kommt einen Tick später.
      workStateLookup: () => (++calls === 1 ? WORK_STATE_NOT_MEASURED : MEASURED),
    });
    sampler.refresh();
    await vi.waitFor(() => expect(sampler.get("frisch").outcome).toBe("none"));
    expect(asked.some((path) => decodeURIComponent(path).includes("source_branch=feat/x"))).toBe(true);
  });

  it("bleibt Git unnötig lang ungemessen, kehrt der Messweg nach der kurzen Wartezeit zurück — ohne Abruf", async () => {
    const sessions = [rec("langsam")];
    const { sampler, asked } = harness(sessions, {
      remotes: { "/nowhere/langsam": "git@gitlab.com:team/proj.git" },
      branches: { "/nowhere/langsam": "feat/x" },
      workStateLookup: () => WORK_STATE_NOT_MEASURED,
    });
    sampler.refresh();
    for (let i = 0; i < 5; i++) await settled();
    expect(sampler.get("langsam")).toEqual(PULL_REQUEST_NOT_MEASURED);
    expect(asked).toEqual([]);
  });

  it("fehlender Forge-Dienst: unbekannt, Forge nicht angebunden — ohne Abruf", async () => {
    const sessions = [rec("s")];
    const { sampler, asked } = harness(sessions, { remotes: { "/nowhere/s": "git@gitlab.com:team/proj.git" }, branches: { "/nowhere/s": "feat/x" }, forge: disabled("forge") });
    sampler.refresh();
    await vi.waitFor(() => expect(sampler.get("s").error).toBe("unsupported-host"));
    expect(asked).toEqual([]);
  });

  it("der konfigurierte GitLab-Host geht an den GitLab-Leser, gitlab.com ebenso", async () => {
    const asked: string[] = [];
    const forge = new ForgeService({
      dataRoot: dir,
      runner: async (argv) => {
        asked.push(argv[0]!);
        return { stdout: argv[0]!.startsWith("projects/team%2Fproj") ? JSON.stringify({ id: 1, path_with_namespace: "team/proj" }) : "[]", stderr: "" };
      },
    });
    const sessions = [rec("selbst"), rec("com")];
    const { sampler } = harness(sessions, { remotes: { "/nowhere/selbst": "git@gitlab.example:team/proj.git", "/nowhere/com": "git@gitlab.com:team/proj.git" }, branches: { "/nowhere/selbst": "feat/x", "/nowhere/com": "feat/x" }, forge });
    sampler.refresh();
    await vi.waitFor(() => expect(sessions.every((s) => sampler.get(s.id).outcome === "none")).toBe(true));
    expect(asked.length).toBeGreaterThan(0);
  });
});
