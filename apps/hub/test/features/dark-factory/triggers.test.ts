import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultDarkFactoryIo } from "../../../src/features/dark-factory/index.ts";
import { DarkFactoryConfig } from "../../../src/features/dark-factory/infrastructure/config-schema.ts";
import { DarkTriggers, type DarkEvent, type DarkSubscription, type DarkTriggerDeps } from "../../../src/features/dark-factory/application/triggers.ts";

/** EPIC-P91 T91.4: Auslöser „Bug angelegt“ (echtes git, lokales Bare-Repo) und „Pflicht-Check rot“ (gh-Attrappe). */
let dir: string;
let busy: boolean;
let allowed: boolean;
let fired: Array<{ id: string; event: DarkEvent }>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "av-dark-trigger-"));
  busy = false;
  allowed = true;
  fired = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const triggers = (sub: DarkSubscription, over: Partial<DarkTriggerDeps> = {}) =>
  new DarkTriggers({
    io: defaultDarkFactoryIo(),
    root: join(dir, "state"),
    subscriptions: () => [sub],
    settings: () => ({ ok: true, config: DarkFactoryConfig.parse({ enabled: true }) }),
    allowsProject: () => allowed,
    busy: () => busy,
    fire: async (id, event) => void fired.push({ id, event }),
    ...over,
  });

describe("Bug angelegt (origin/main)", () => {
  const project = () => join(dir, "project");
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const sub = (): DarkSubscription => ({ id: "aut-bug", generation: 1, event: "bug_created", project: project() });
  /** Ein Bug landet auf origin/main — von einem zweiten Klon aus. */
  const push = (number: string, status: string) => {
    const other = join(dir, "other");
    mkdirSync(join(other, "bugs"), { recursive: true });
    writeFileSync(join(other, "bugs", `bug-${number}-etwas.md`), `---\nid: BUG-${number}\nstatus: ${status}\n---\n\n# x\n`);
    git(other, "add", "-A");
    git(other, "commit", "-qm", `bug ${number}`);
    git(other, "push", "-q", "origin", "HEAD:main");
  };

  beforeEach(() => {
    const origin = join(dir, "origin.git");
    git(dir, "init", "-q", "--bare", "-b", "main", origin);
    for (const name of ["other", "project"]) {
      git(dir, "clone", "-q", origin, join(dir, name));
      for (const [k, v] of [["user.email", "t@test"], ["user.name", "t"], ["commit.gpgsign", "false"], ["core.hooksPath", "/dev/null"]]) git(join(dir, name), "config", k!, v!);
    }
    push("0001", "open");
  });

  it("Altbestand löst nichts aus; ein neuer offener Bug genau einmal, auch nach Neustart", async () => {
    const t = triggers(sub());
    await t.poll();
    expect(fired).toEqual([]);
    push("0002", "open");
    push("0003", "done");
    await t.poll();
    await t.poll();
    await triggers(sub()).poll();
    expect(t.errors()).toEqual({});
    expect(fired).toEqual([{ id: "aut-bug", event: { target: "BUG-0002", goal: "Bug BUG-0002 beheben (Beschreibung: bugs/bug-0002-etwas.md)." } }]);
  });

  it("während ein Lauf offen ist, wartet das Ereignis", async () => {
    const t = triggers(sub());
    await t.poll();
    push("0002", "open");
    busy = true;
    await t.poll();
    expect(fired).toEqual([]);
    busy = false;
    await t.poll();
    expect(fired.map((f) => f.event.target)).toEqual(["BUG-0002"]);
  });

  it("außerhalb der Allowlist läuft kein Befehl; der Grund ist sichtbar", async () => {
    allowed = false;
    const calls: string[][] = [];
    const t = triggers(sub(), { run: async (argv) => (calls.push(argv), "") });
    await t.poll();
    expect(calls).toEqual([]);
    expect(t.errors()["aut-bug"]).toContain("darkFactory.projects");
  });
});

describe("Pflicht-Check rot auf main", () => {
  const sub: DarkSubscription = { id: "aut-ci", generation: 1, event: "verify_red_main", project: "/srv/repo" };
  const sha = (c: string) => c.repeat(40);
  const answer = (...runs: Array<[string, string | null, string]>) => JSON.stringify({ check_runs: runs.map(([name, conclusion, head]) => ({ name, status: conclusion === null ? "in_progress" : "completed", conclusion, head_sha: head })) });

  it("feuert je rotem Commit einmal, nie für grün, laufend oder fremde Checks", async () => {
    let out = answer(["verify", "success", sha("a")]);
    const calls: string[][] = [];
    const t = triggers(sub, { run: async (argv) => (calls.push(argv), out) });
    await t.poll();
    out = answer(["verify", null, sha("b")], ["docs", "failure", sha("b")]);
    await t.poll();
    expect(fired).toEqual([]);
    out = answer(["verify", "failure", sha("b")]);
    await t.poll();
    await t.poll();
    expect(fired.map((f) => f.event.target)).toEqual(["CI-bbbbbbb"]);
    expect(fired[0]!.event.goal).toContain(`Pflicht-Check verify ist auf main rot (Commit ${sha("b")})`);
    expect(calls[0]).toEqual(["gh", "api", "repos/{owner}/{repo}/commits/main/check-runs?per_page=100"]);
  });

  it("schon beim ersten Blick rot ist Ausgangslage", async () => {
    const t = triggers(sub, { run: async () => answer(["verify", "failure", sha("a")]) });
    await t.poll();
    await t.poll();
    expect(fired).toEqual([]);
  });

  it.each([
    ["{}", "check_runs fehlt"],
    ['{"check_runs":[{"name":"verify"}]}', "ohne name/status/head_sha"],
  ])("unbekanntes Format %s wird laut statt als grün gelesen", async (out, message) => {
    const t = triggers(sub, { run: async () => out });
    await t.poll();
    expect(t.errors()["aut-ci"]).toContain(message);
  });
});
