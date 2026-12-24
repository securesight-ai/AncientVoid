import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PullRequestState } from "@ancientvoid/contracts";
import { ForgeService } from "../../../src/features/forge/infrastructure/forge-service.ts";
import { ForgeReadError, type PullRequestError, PullRequestReader, selectPullRequest } from "../../../src/features/forge/application/pull-requests.ts";
import type { BranchPrReader, PrCandidate } from "../../../src/features/forge/application/ports.ts";
import { parseRemoteUrl } from "../../../src/features/forge/infrastructure/git.ts";

/** EPIC-P123 T123.3 / ADR-0163 (AC-P123-3, 4): Wahl am Zweig, Zuordnung über den Host, Puffer je Zweig. */

const pr = (number: number, state: "open" | "merged" | "closed", updatedAt = "2026-12-01T00:00:00.000Z"): PrCandidate => ({ number, title: `PR ${number}`, open: state === "open", merged: state === "merged", updatedAt, ci: null });
const UNSUPPORTED = { outcome: "unknown", number: null, title: null, error: "unsupported-host", ci: null, measuredAt: null } as const;
const unknown = (error: NonNullable<PullRequestState["error"]>): PullRequestState => ({ outcome: "unknown", number: null, title: null, error, ci: null, measuredAt: null });

function countingReader(candidates: PrCandidate[] | ((args: { projectPath: string; branch: string }) => Promise<PrCandidate[]>)) {
  const calls: Array<{ projectPath: string; branch: string }> = [];
  const reader: BranchPrReader = {
    read: async (args) => {
      calls.push(args);
      return typeof candidates === "function" ? candidates(args) : candidates;
    },
  };
  return { reader, calls };
}

describe("Wahl am Zweig (AC-P123-4)", () => {
  it("drei PRs am Zweig: der neueste geschlossene ohne Merge gilt nicht, der neueste gemergte schon", () => {
    const branch = [pr(1, "closed", "2026-11-01T00:00:00.000Z"), pr(2, "merged", "2026-12-01T00:00:00.000Z"), pr(3, "closed", "2026-11-20T00:00:00.000Z")];
    expect(selectPullRequest(branch)).toEqual({ number: 2, title: "PR 2", updatedAt: "2026-12-01T00:00:00.000Z" });
  });

  it("der offene gewinnt, auch wenn er älter ist", () => {
    const branch = [pr(1, "closed"), pr(2, "merged", "2026-12-10T00:00:00.000Z"), pr(3, "open", "2026-11-01T00:00:00.000Z")];
    expect(selectPullRequest(branch)).toEqual({ number: 3, title: "PR 3", updatedAt: "2026-11-01T00:00:00.000Z" });
  });

  it("unter mehreren offenen gilt der neueste; geschlossen ohne Merge ist `closed`; leer heißt `none`", async () => {
    expect(selectPullRequest([pr(1, "open", "2026-12-01T00:00:00.000Z"), pr(2, "open", "2026-12-09T00:00:00.000Z")])?.number).toBe(2);
    expect(selectPullRequest([])).toBeNull();
    const dir = await mkdtemp(join(tmpdir(), "pr-reader-"));
    try {
      const service = new ForgeService({ dataRoot: dir, runner: async () => ({ stdout: "[]", stderr: "" }) });
      const github = "git@github.com:team/proj.git";
      const closed = await readerFor({ "/repo": github }, [pr(5, "closed")], service).read({ workdir: "/repo", branch: "feat/x" });
      expect(closed).toEqual({ outcome: "closed", number: 5, title: "PR 5", error: null, ci: null, measuredAt: expect.any(String) });
      const none = await readerFor({ "/repo": github }, [], service).read({ workdir: "/repo", branch: "feat/y" });
      expect(none).toMatchObject({ outcome: "none", number: null, title: null, error: null });
      const merged = await readerFor({ "/repo": github }, [pr(6, "merged")], service).read({ workdir: "/repo", branch: "feat/z" });
      expect(merged.outcome).toBe("merged");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("die CI des gewählten PRs steht im Zustand: läuft, grün, rot", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pr-reader-ci-"));
    try {
      const service = new ForgeService({ dataRoot: dir, runner: async () => ({ stdout: "[]", stderr: "" }) });
      const github = "git@github.com:team/proj.git";
      for (const ci of ["pending", "green", "red"] as const) {
        const state = await readerFor({ "/repo": github }, [{ ...pr(9, "open"), ci }], service).read({ workdir: "/repo", branch: `feat/${ci}` });
        expect(state, ci).toMatchObject({ outcome: "open", number: 9, ci });
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

function readerFor(remotes: Record<string, string | null>, candidates: Parameters<typeof countingReader>[0], service: Pick<ForgeService, "cached">) {
  const { reader, calls } = countingReader(candidates);
  const pullRequests = new PullRequestReader({
    git: { remoteUrl: async (workdir) => remotes[workdir] ?? null, parseRemoteUrl },
    readerFor: (host) => (host === "github.com" || host === "gitlab.com" ? reader : undefined),
    service,
  });
  return { read: (args: { workdir: string; branch: string }) => pullRequests.read(args), calls };
}

describe("PullRequestReader (AC-P123-3)", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "pr-reader-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const service = () => new ForgeService({ dataRoot: dir, runner: async () => ({ stdout: "[]", stderr: "" }) });

  it("Zuordnung: ohne Remote, unlesbare Remote, anderer Host → „unbekannt, Forge nicht angebunden“, ohne den Forge zu fragen", async () => {
    const other = readerFor({ a: null, b: "kein remote", c: "git@git.sr.ht/~team/proj.git" }, [pr(1, "open")], service());
    expect(await other.read({ workdir: "/a", branch: "feat" })).toEqual(UNSUPPORTED);
    expect(await other.read({ workdir: "/b", branch: "feat" })).toEqual(UNSUPPORTED);
    expect(await other.read({ workdir: "/c", branch: "feat" })).toEqual(UNSUPPORTED);
    expect(other.calls).toEqual([]);
  });

  it("je Zweig höchstens ein Abruf: zwei Arbeitskopien am selben Projekt fragen den Forge einmal", async () => {
    const { read, calls } = readerFor({ "/w1": "https://github.com/team/proj.git", "/w2": "git@github.com:team/proj.git" }, [pr(1, "open")], service());
    await read({ workdir: "/w1", branch: "feat/a" });
    await read({ workdir: "/w2", branch: "feat/a" });
    await read({ workdir: "/w1", branch: "feat/b" });
    expect(calls).toEqual([
      { projectPath: "team/proj", branch: "feat/a" },
      { projectPath: "team/proj", branch: "feat/b" },
    ]);
  });

  it("die Zeit zu leben ist je Aufruf wählbar; ohne Option gilt die des Dienstes", async () => {
    const svc = service();
    const fetches: string[] = [];
    const fresh = await svc.cached("kurz", async () => { fetches.push("1"); return 1; }, { ttlMs: 0 });
    const again = await svc.cached("kurz", async () => { fetches.push("2"); return 2; }, { ttlMs: 0 });
    expect([fetches, again.data, fresh.staleError]).toEqual([["1", "2"], 2, null]);
    const first = await svc.cached("alt", async () => "a");
    expect(await svc.cached("alt", async () => "b")).toEqual(first);
  });
  it("Fehler sichtbar: der letzte gute Wert bleibt mit Alter und Fehlerklasse; ohne früheren Wert heißt die Lage unbekannt mit der Klasse", async () => {
    let outcome: PullRequestError | "ok" = "rate-limited";
    // Die Zeit zu leben des Puffers ist je Zweig 60 s: erst nach ihr fragt derselbe Zweig wieder den Forge.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { read } = readerFor({ "/w": "git@github.com:team/proj.git" }, async () => {
        if (outcome === "ok") return [pr(7, "open")];
        throw new ForgeReadError(outcome, outcome);
      }, service());
      expect(await read({ workdir: "/w", branch: "feat/a" })).toEqual(unknown("rate-limited"));
      outcome = "ok";
      const good = await read({ workdir: "/w", branch: "feat/a" });
      expect(good).toMatchObject({ outcome: "open", number: 7, error: null });
      // Vor Ablauf der Zeit trifft der Puffer zu und fragt niemanden.
      expect(await read({ workdir: "/w", branch: "feat/a" })).toEqual(good);
      vi.setSystemTime(Date.now() + 61_000);
      outcome = "timeout";
      expect(await read({ workdir: "/w", branch: "feat/a" })).toEqual({ ...good, error: "timeout" });
      outcome = "offline";
      expect(await read({ workdir: "/w", branch: "feat/neu" })).toEqual(unknown("offline"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("eine unbekannte Ausnahme und ein abgebrochener Aufruf tragen ihre Klasse", async () => {
    const errors: Array<[unknown, PullRequestState["error"]]> = [[Object.assign(new Error("killed"), { killed: true }), "timeout"], [new Error("sonstwas"), "failed"]];
    for (const [err, expected] of errors) {
      const { read } = readerFor({ "/w": "git@github.com:team/proj.git" }, async () => { throw err; }, service());
      expect((await read({ workdir: "/w", branch: "feat/e" })).error).toBe(expected);
    }
  });
});
