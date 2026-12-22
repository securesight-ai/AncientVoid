import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultEntireIo } from "../../../src/features/entire/index.ts";
import { EntireService, parseEntireOrigin } from "../../../src/features/entire/application/api.ts";

/** EPIC-P91 T91.10 (ADR-0132): Entire nur lesend, gegen eine Attrappe der CLI. */
const fake = fileURLToPath(new URL("./fixtures/fake-entire.mjs", import.meta.url));
const CHECKPOINT = "01M8MA2994ZYBZMZSSV81C6W25";
const list = (...numbers: number[]) => JSON.stringify({ items: numbers.map((number) => ({ id: `t${number}`, number, title: `Trail ${number}`, body: "Absicht", status: "open", url: "javascript:alert(1)" })), nextPageToken: null });

describe("Origin → Entire-Repo", () => {
  it("erkennt GitHub-Remotes, sonst nichts", () => {
    for (const url of ["https://github.com/acme/AncientVoid.git", "git@github.com:acme/AncientVoid.git\n", "ssh://git@github.com/acme/AncientVoid", "https://token@github.com/acme/AncientVoid"]) {
      expect(parseEntireOrigin(url)).toEqual({ owner: "acme", name: "AncientVoid" });
    }
    for (const url of ["https://gitlab.com/a/b.git", "https://github.com.evil.test/a/b", "git@github.com:--x/y", "https://github.com/a/..", ""]) {
      expect(parseEntireOrigin(url)).toBeNull();
    }
  });
});

describe.skipIf(process.platform === "win32")("EntireService", () => {
  let dir: string;
  let project: string;
  let clock: number;
  const script = (scenario: Record<string, unknown>) => writeFileSync(join(dir, "scenario.json"), JSON.stringify(scenario));
  const calls = () => (existsSync(join(dir, "calls.jsonl")) ? readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { args: string[]; cwd: string }) : []);
  const service = (extra: Partial<ConstructorParameters<typeof EntireService>[0]> = {}) => new EntireService({ root: join(dir, "cwd"), command: fake, now: () => clock, io: defaultEntireIo(), env: process.env, ...extra });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-entire-"));
    project = join(dir, "project");
    execFileSync("git", ["init", "-q", project]);
    execFileSync("git", ["-C", project, "remote", "add", "origin", "git@github.com:acme/AncientVoid.git"]);
    process.env.FAKE_ENTIRE_DIR = dir;
    clock = Date.parse("2026-11-29T10:00:00Z");
  });
  afterEach(async () => {
    delete process.env.FAKE_ENTIRE_DIR;
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("reicht die gespritzte Umgebung mit NO_COLOR und GIT_TERMINAL_PROMPT an die CLI", async () => {
    script({ "trail list": { stdout: list(7) }, "trail show 7": { file: "show.json" } });
    const base = defaultEntireIo();
    const envs: NodeJS.ProcessEnv[] = [];
    const io = { ...base, execFile: (f: string, a: readonly string[], o?: Parameters<typeof base.execFile>[2]) => (o?.env && envs.push(o.env), base.execFile(f, a, o)) };
    await service({ io, env: { AV_ENTIRE_TEST: "1", NO_COLOR: "" } }).trails(project);
    expect(envs.length).toBeGreaterThan(0);
    for (const env of envs) expect(env).toMatchObject({ AV_ENTIRE_TEST: "1", NO_COLOR: "1", GIT_TERMINAL_PROMPT: "0" });
  });

  it("zwei Instanzen zählen ihre Prozessaufrufe getrennt über ihr eigenes I/O", async () => {
    script({ "trail list": { stdout: list(7) }, "trail show 7": { file: "show.json" }, "trail timeline": { file: "timeline.json" }, "checkpoint explain": { file: "explain.json" } });
    const counted = () => {
      const seen: string[] = [];
      const base = defaultEntireIo();
      return { seen, io: { ...base, execFile: (f: string, a: readonly string[], o?: Parameters<typeof base.execFile>[2]) => (seen.push(f), base.execFile(f, a, o)) } };
    };
    const one = counted();
    const two = counted();
    await service({ io: one.io }).trails(project);
    expect(one.seen.length).toBeGreaterThan(0);
    expect(two.seen).toEqual([]);
    await service({ io: two.io }).trails(project);
    expect(two.seen.length).toBeGreaterThan(0);
  });

  it("liest Trails mit Branches und Gates dieses Repos; nur lesende Befehle, nie im Projekt", async () => {
    script({ "trail list": { stdout: list(7) }, "trail show 7": { file: "show.json" }, "trail timeline": { file: "timeline.json" }, "checkpoint explain": { file: "explain.json" } });
    const entire = service();
    const report = await entire.trails(project);
    expect(report).toMatchObject({ ok: true, repo: "gh/acme/AncientVoid", truncated: false, trails: [{ number: 7, intent: "Absicht" }] });
    if (!report.ok) return;
    expect(report.trails[0]!.url).toBeUndefined();
    expect(report.trails[0]!.changes).toEqual([
      expect.objectContaining({ branch: "ralph/BUG-0001", base: "main", mergeable: false, readyForReview: true, gates: [expect.objectContaining({ key: "approvals", blocking: true, outcome: "failed", reviewers: [{ login: "reviewer", state: "pending" }] })] }),
    ]);

    const timeline = await entire.timeline(project, 7, "ralph/BUG-0001");
    expect(timeline).toMatchObject({ ok: true, truncated: true, entries: [{ kind: "commit", actor: "reviewer", agents: ["Claude Code"] }, { kind: "review", findings: 2 }, { kind: "neu", unreadable: true }] });

    const checkpoint = await entire.checkpoint(project, CHECKPOINT);
    expect(checkpoint).toMatchObject({ ok: true, id: CHECKPOINT, branch: "feat/beispiel" });
    expect(checkpoint.ok && checkpoint.sessions[0]!.tokens!.input).toBeGreaterThan(0);

    expect(calls().map((c) => c.args.slice(0, 2).join(" "))).toEqual(["trail list", "trail show", "trail timeline", "checkpoint explain"]);
    expect(new Set(calls().map((c) => c.cwd))).toEqual(new Set([join(dir, "cwd")]));
    expect(execFileSync("git", ["-C", project, "status", "--porcelain", "--ignored"]).toString()).toBe("");
  });

  it("die echte leere Liste ist verbunden und leer", async () => {
    script({ "trail list": { file: "list-empty.json" } });
    expect(await service().trails(project)).toMatchObject({ ok: true, trails: [], truncated: false });
  });

  it.each([
    ["err-logged-out.txt", "not_logged_in"],
    ["err-logged-out-explain.txt", "not_logged_in"],
    ["err-repo-404.txt", "not_linked"],
    ["err-checkpoint-unavailable.txt", "not_found"],
  ])("AC-P91-8: echte Meldung %s → %s", async (errFile, reason) => {
    script({ "checkpoint explain": { errFile, exit: 1 } });
    const result = await service().checkpoint(project, CHECKPOINT);
    expect(result).toMatchObject({ ok: false, reason });
    expect(JSON.stringify(result)).not.toContain("@eu.auth");
  });

  it("AC-P91-8: ohne CLI, ohne GitHub-Remote, bei Hänger und fremdem Format: benannt, nie geworfen", async () => {
    expect(await service({ command: join(dir, "fehlt") }).trails(project)).toMatchObject({ ok: false, reason: "cli_missing", message: expect.stringContaining("Entire nicht verbunden") });
    script({ "trail list": { sleepMs: 5_000, stdout: list() } });
    expect(await service({ timeoutMs: 200 }).trails(project)).toMatchObject({ ok: false, reason: "timeout" });
    script({ "trail list": { stdout: "Tabelle statt JSON" } });
    expect(await service().trails(project)).toMatchObject({ ok: false, reason: "format" });
    script({ "trail list": { stdout: JSON.stringify({ trails: [] }) } });
    expect(await service().trails(project)).toMatchObject({ ok: false, reason: "format", message: expect.stringContaining("items") });
    execFileSync("git", ["-C", project, "remote", "remove", "origin"]);
    const before = calls().length;
    expect(await service().trails(project)).toMatchObject({ ok: false, reason: "not_linked" });
    expect(calls()).toHaveLength(before);
  });

  it("ein Trail ohne lesbare Details bleibt sichtbar", async () => {
    script({ "trail list": { stdout: list(7, 8) }, "trail show 7": { file: "show.json" }, "trail show 8": { stderr: "kaputt", exit: 1 } });
    const report = await service().trails(project);
    expect(report.ok && report.trails.map((t) => [t.number, t.changes.length, t.incomplete])).toEqual([[7, 1, undefined], [8, 0, "Entire nicht verbunden: kaputt"]]);
  });

  it("cached Antworten 60 s und Fehler 30 s; gleichzeitige Fragen teilen sich den Aufruf", async () => {
    script({ "checkpoint explain": { errFile: "err-logged-out.txt", exit: 1 } });
    const entire = service();
    await Promise.all([entire.checkpoint(project, CHECKPOINT), entire.checkpoint(project, CHECKPOINT)]);
    expect(calls()).toHaveLength(1);
    script({ "checkpoint explain": { file: "explain.json" } });
    clock += 29_000;
    expect(await entire.checkpoint(project, CHECKPOINT)).toMatchObject({ ok: false });
    clock += 2_000;
    expect(await entire.checkpoint(project, CHECKPOINT)).toMatchObject({ ok: true });
    clock += 59_000;
    await entire.checkpoint(project, CHECKPOINT);
    expect(calls()).toHaveLength(2);
  });

  describe("T91.12: Branch eines Dark-Laufs als Trail verknüpfen", () => {
    const input = { branch: "ralph/BUG-0001", base: "main", title: "Ralph dark: BUG-0001", body: "-x Pull Request: https://github.test/pull/1" };
    const titled = (...numbers: number[]) => JSON.stringify({ items: numbers.map((number) => ({ id: `t${number}`, number, title: input.title, status: "open" })) });
    const writes = () => calls().map((c) => c.args).filter((a) => a[1] === "create" || a[1] === "link");

    it("ohne Trail: legt ihn mit Repo, Branch und Basis an", async () => {
      script({ "trail list": { stdout: list(3) }, "trail create": { stdout: JSON.stringify({ number: 9 }) } });
      expect(await service().linkBranch(project, input)).toEqual({ ok: true, number: 9, action: "created" });
      expect(writes()).toEqual([["trail", "create", "--project", "gh/acme", "--repo", "gh/acme/AncientVoid", `--title=${input.title}`, `--body=${input.body}`, "--branch=ralph/BUG-0001", "--base=main", "--json"]]);
      expect(new Set(calls().map((c) => c.cwd))).toEqual(new Set([join(dir, "cwd")]));
    });

    it("Branch schon verknüpft: schreibt nichts", async () => {
      script({ "trail list": { stdout: titled(7) }, "trail show 7": { file: "show.json" } });
      expect(await service().linkBranch(project, input)).toEqual({ ok: true, number: 7, action: "existing" });
      expect(writes()).toEqual([]);
    });

    it("halb angelegter Trail: ergänzt den Branch statt eines zweiten Trails", async () => {
      script({ "trail list": { stdout: titled(8) }, "trail show 8": { stdout: JSON.stringify({ id: "t8", changes: [] }) }, "trail link": { stdout: "{}" } });
      expect(await service().linkBranch(project, input)).toEqual({ ok: true, number: 8, action: "linked" });
      expect(writes()).toEqual([["trail", "link", "8", "--project", "gh/acme", "--repo", "gh/acme/AncientVoid", "--branch=ralph/BUG-0001", "--base=main", "--json"]]);
    });

    it.each([
      ["nicht angemeldet", { "trail list": { errFile: "err-logged-out.txt", exit: 1 } }, "not_logged_in"],
      ["Liste unbekannt", { "trail list": { stdout: "{}" } }, "format"],
      ["Trail nicht lesbar", { "trail list": { stdout: titled(7) }, "trail show 7": { stderr: "kaputt", exit: 1 } }, "error"],
    ])("AC-P91-8: %s → nichts wird geschrieben", async (_name, scenario, reason) => {
      script(scenario);
      expect(await service().linkBranch(project, input)).toMatchObject({ ok: false, reason });
      expect(writes()).toEqual([]);
    });

    it("gleichzeitige Aufrufe legen nur einen Trail an; ein Fehlschlag bleibt wiederholbar", async () => {
      script({ "trail list": { stdout: list() }, "trail create": { stderr: "boom", exit: 1 } });
      const entire = service();
      await Promise.all([entire.linkBranch(project, input), entire.linkBranch(project, input)]);
      expect(writes()).toHaveLength(1);
      script({ "trail list": { stdout: list() }, "trail create": { stdout: JSON.stringify({ number: 10 }) } });
      expect(await entire.linkBranch(project, input)).toMatchObject({ ok: true, number: 10 });
    });

    it("ein Branch, der wie ein Schalter aussieht, erreicht die CLI nicht", async () => {
      await expect(service().linkBranch(project, { ...input, branch: "--force" })).rejects.toThrow(RangeError);
      expect(calls()).toEqual([]);
    });
  });

  it("Werte, die wie Schalter aussehen, erreichen die CLI nicht", async () => {
    const entire = service();
    await expect(entire.checkpoint(project, "--help")).rejects.toThrow(RangeError);
    await expect(entire.timeline(project, 1, "--repo=x")).rejects.toThrow(RangeError);
    await expect(entire.timeline(project, 0, "main")).rejects.toThrow(RangeError);
    expect(calls()).toEqual([]);
  });
});
