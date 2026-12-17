import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { DarkWorld } from "./support/dark-world.ts";

/**
 * EPIC-P91 T91.2/T91.3 (ADR-0129): Betriebsart `dark` — Trennung von
 * `goal-gate`, grüner Weg und die Gates `verify` und `review`. Alles gegen
 * Attrappen: lokales Bare-Repo statt GitHub, `gh`- und Agenten-Skript.
 */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const BRANCH = "ralph/EPIC-X";
const merges = () => world.ghCalls("pr merge").filter((c) => !c.includes("--disable-auto"));

describe("AC-P91-1: Trennung", () => {
  it("goal-gate endet bei wartend: kein Push, kein PR, kein Merge, keine Bremsen gefragt", async () => {
    const run = await world.start({ mode: "goal-gate" });
    await waitFor(() => run.payloads("loop.notify").some((p) => p.status === "wartend"), 12_000);
    expect(run.payloads("loop.notify").find((p) => p.status === "wartend")).toMatchObject({ level: "1" });
    expect(String(run.payloads("loop.notify")[0]!.reason)).toContain("wartet auf Abnahme");
    expect(world.ghCalls()).toEqual([]);
    expect(world.gateLog).toEqual([]);
    expect(world.outcomes).toEqual([]);
    expect(world.remoteHead(BRANCH)).toBeNull();
    expect(world.remoteHead("main")).toBe(world.baseSha);
    // Der Connector legt keinen Branch an und blendet nichts aus — das ist allein dark.
    expect(world.git(world.dir, "branch", "--list", "ralph/*")).toBe("");
    expect(readFileSync(join(world.dir, ".git", "info", "exclude"), "utf8")).not.toContain(".ralph");
    expect(run.ctx.spawned.every((argv) => argv[0] !== "sh")).toBe(true);
    expect(run.payloads("loop.info")).toEqual([]);
    expect(run.cursors.every((c) => !("dark" in c))).toBe(true);
    expect(world.reviewSpecs).toEqual([expect.not.objectContaining({ darkRun: expect.anything() })]);
    await run.connector.stop(run.handle, run.ctx);
  });

  it("dark ist riskant deklariert mit den Gates verify|review|ci|merge; goal-gate bleibt Vorgabe", () => {
    const caps = world.connector().capabilities();
    expect(caps.modes).toEqual(["goal-gate", "dark"]);
    expect(caps.riskyModes).toEqual(["dark"]);
    expect(caps.gates).toEqual(["verify", "review", "ci", "merge"]);
  });

  it("dark startet nicht ohne Hub-Bremsen, nach Ablehnung oder mit unbekannter Betriebsart", async () => {
    await expect(world.start({ gate: null })).rejects.toThrow(/Bremsen des Hubs/);
    world.off = "Not-Aus: Dark Factory ist aus";
    await expect(world.start()).rejects.toThrow(/abgelehnt: Not-Aus/);
    await expect(world.start({ mode: "darker" })).rejects.toThrow(/Betriebsart/);
    await expect(world.start({ mode: "goal-gate", options: { role: "review", darkRun: "../x", reviewRun: "a" } })).rejects.toThrow(/darkRun/);
    expect(world.agentRuns()).toBe("");
    expect(world.git(world.dir, "branch", "--list", "ralph/*")).toBe("");
  });
});

describe("AC-P91-2: Merge nur bei Grün", () => {
  it("grüner Weg: ein PR, genau ein `gh pr merge --auto --merge` nach Freigabe, Ergebnis merged", async () => {
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged", level: "1", prUrl: "https://github.test/o/r/pull/1" });
    expect(world.outcomes).toEqual([{ result: "merged", prUrl: "https://github.test/o/r/pull/1" }]);
    const head = world.gh().prs[0]!.headRefOid;
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(merges()).toEqual([`pr merge 1 --auto --merge --match-head-commit ${head} --subject ! F ralph: Dark-Lauf EPIC-X — T1.1`]);
    expect(world.gateLog).toEqual(["admit EPIC-X", "authorizeMerge nach 0 Merge-Aufrufen"]);
    expect(world.remoteHead("main")).toBe(head);
    expect(run.payloads("loop.progress").flatMap((p) => (p.gate ? [`${(p.gate as { name: string }).name}:${(p.gate as { state: string }).state}`] : []))).toEqual(
      ["verify:running", "verify:green", "review:running", "review:green", "ci:running", "ci:green", "merge:running", "merge:green"],
    );
    expect(run.payloads("loop.info")[0]).toMatchObject({ mode: "dark" });
    // Der Checkout ist zurückgegeben, der gemergte Branch lokal weg.
    expect(world.git(world.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(world.git(world.dir, "branch", "--list", "ralph/*")).toBe("");
    // K5: kompakte Ereignisse.
    for (const event of run.ctx.events) expect(JSON.stringify(event).length).toBeLessThan(4 * 1024);
  });

  it("Abschluss-Wächter: der Agent bekommt Regel 8; fehlt das Skript im Projekt, bleibt der Beleg laut aus — der Merge steht", async () => {
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(world.prompts.some((p) => p.includes("Hake Aufgaben im Epic nicht selbst ab"))).toBe(true);
    expect(run.payloads("loop.evidence")).toMatchObject([{ ok: false, reason: "finish-gate.mjs fehlt im Projekt" }]);
  });

  it("Abschluss-Wächter: nach dem Merge setzt der Hub den Beleg — PR, Epic, erledigte Aufgaben, gh des Hub, im Projekt-Checkout", async () => {
    const calls = join(world.dir, "finish-gate.calls");
    mkdirSync(join(world.dir, "scripts"), { recursive: true });
    writeFileSync(
      join(world.dir, "scripts", "finish-gate.mjs"),
      `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args: process.argv.slice(2), gh: process.env.FINISH_GATE_GH, cwd: process.cwd() }) + "\\n");\nconsole.log(JSON.stringify({ ok: true, tasks: ["T1.1"] }));\n`,
    );
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    const call = JSON.parse(readFileSync(calls, "utf8"));
    expect(call.args).toEqual(["tick", "--pr", "1", "--epic", "X", "--tasks", "T1.1"]);
    expect(call.gh).toMatch(/fake-gh$/);
    expect(call.cwd).toBe(world.dir);
    expect(run.payloads("loop.evidence")).toMatchObject([{ ok: true, tasks: 1 }]);
  });

  it("die Review läuft mit frischer State-Datei, geprüftem Bereich und ohne eigene Betriebsart", async () => {
    mkdirSync(join(world.dir, ".ralph"), { recursive: true });
    // Altes grünes Urteil unter dem Namen von ADR-0113 — darf nichts freigeben.
    writeFileSync(join(world.dir, ".ralph", "EPIC-X-review-state.json"), JSON.stringify({ status: "wartend" }));
    world.behave({ review: "silent" });
    world.limits.reviewTimeoutMs = 800;
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "review" });
    const spec = world.reviewSpecs[0]!;
    expect(spec).toMatchObject({ role: "review", darkRun: "dark-session", mode: "" });
    expect(spec.reviewRange).toMatch(new RegExp(`^${world.baseSha}\\.\\.\\.[0-9a-f]{40}$`));
    expect(world.agentRuns()).toContain(`EPIC-X-review-${spec.reviewRun}-state.json`);
    expect(world.ghCalls("pr create")).toEqual([]);
    expect(world.remoteHead(BRANCH)).toBeNull();
  });

  it.each([
    ["Arbeitslauf blockiert", { work: "blocked" }, "verify", /blocked/],
    ["Aufgaben offen", { work: "lazy" }, "verify", /offen: T1\.1/],
    ["keine Commits", { work: "nocommit" }, "verify", /Keine Commits/],
    ["nicht committet", { work: "dirty" }, "verify", /nicht sauber/],
    ["CI-Definition geändert", { work: "ci" }, "verify", /Änderung an der CI/],
    ["Diff zu groß", { work: "big" }, "verify", /Diff zu groß: 500/],
    ["Binärdatei", { work: "binary" }, "verify", /Binärdatei/],
    ["Review rot", { review: "blocked" }, "review", /Review blocked/],
    ["Stand nach Review geändert", { review: "commit" }, "review", /geändert/],
  ])("rot ohne Push und Merge: %s", async (_name, behaviour, gate, reason) => {
    world.behave(behaviour);
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", level: "2", gate });
    expect(world.outcomes).toEqual([expect.objectContaining({ result: "blocked", gate, reason: expect.stringMatching(reason) })]);
    expect(world.ghCalls("pr create")).toEqual([]);
    expect(world.ghCalls("pr merge")).toEqual([]);
    expect(world.remoteHead(BRANCH)).toBeNull();
    expect(world.remoteHead("main")).toBe(world.baseSha);
  });

  it("rot: Review nicht startbar — ohne Review-Rolle kein Merge", async () => {
    const run = await world.start({ review: false });
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "review" });
    expect(world.ghCalls()).toEqual([]);
  });

  it("rot: Review am Turn-Limit ohne Urteil endet sofort als blocked (kein Warten bis zum Zeitlimit)", async () => {
    world.behave({ review: "silent" });
    world.limits.reviewTimeoutMs = 60_000;
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "review", reason: expect.stringContaining("Turn-Limit") });
  });

  it("ADR-0141: ein unsauberer Projekt-Checkout stört den Start nicht — der Lauf zieht sich seinen eigenen Worktree", async () => {
    // Fremde Handarbeit im Checkout: eine untracked Datei, ein untracked Verzeichnis, eine geänderte Datei.
    writeFileSync(join(world.dir, "fremd.txt"), "Handarbeit\n");
    mkdirSync(join(world.dir, "untracked-dir"));
    writeFileSync(join(world.dir, "untracked-dir", "x.txt"), "x\n");
    appendFileSync(join(world.dir, "epics", "EPIC-X-beispiel.md"), "# geändert\n");
    const before = world.git(world.dir, "status", "--porcelain");
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged", level: "1" });
    const dark = run.cursors.at(-1)!.dark as { workDir: string; branch: string };
    expect(dark).toMatchObject({ branch: BRANCH, workDir: join(dirname(world.dir), ".project-ralph", "dark", "worktrees", "ralph_EPIC-X") });
    // Der Agent hat im Worktree gearbeitet ( Epic-Datei der Basis, nicht die geänderte im Checkout) …
    expect(world.agentRuns()).toContain("work ");
    expect(run.payloads("loop.info").some((p) => p.workDir === dark.workDir)).toBe(true);
    // … und der Checkout des Menschen ist exakt wie vorher.
    expect(world.git(world.dir, "status", "--porcelain")).toBe(before);
    expect(readFileSync(join(world.dir, "fremd.txt"), "utf8")).toBe("Handarbeit\n");
    expect(world.git(world.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(world.git(world.dir, "branch", "--list", "ralph/*")).toBe("");
    // Nach dem Merge räumt der Lauf seinen Worktree weg.
    expect(existsSync(dark.workDir)).toBe(false);
    expect(world.git(world.dir, "worktree", "list")).not.toContain("ralph_EPIC-X");
  });

  it("ADR-0141: ein angehaltener Lauf behält seinen Worktree — „Weiter“ arbeitet dort weiter", async () => {
    world.behave({ work: "blocked" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify" });
    const workDir = (run.cursors.at(-1)!.dark as { workDir: string }).workDir;
    expect(world.git(workDir, "rev-parse", "--abbrev-ref", "HEAD")).toBe(BRANCH);
    expect(world.git(world.dir, "worktree", "list")).toContain("ralph_EPIC-X");
    expect(world.git(world.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(run.payloads("loop.hold").at(-1)).toMatchObject({ workDir });
  });

  it("rot: Branch ralph/<ziel> existiert schon", async () => {
    world.git(world.dir, "push", "-q", "origin", `HEAD:refs/heads/${BRANCH}`);
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("existiert bereits") });
    expect(world.agentRuns()).toBe("");
  });
});

describe("Startvertrag und Wächter im Lauf", () => {
  it("A2: die Bestätigung ist ein Schalter ohne Vorgabe-Zustand „an“, und nur \"true\" gilt", async () => {
    expect(world.connector().capabilities().options.find((o) => o.key === "defined")).toMatchObject({ kind: "toggle" });
    for (const value of ["", "false", "ja"]) await expect(world.start({ options: { defined: value } })).rejects.toThrow("defined=true");
  });

  it("ohne ausdrückliche Bestätigung (defined=true) startet kein Dark-Lauf", async () => {
    await expect(world.start({ options: { defined: "" } })).rejects.toThrow("defined=true");
    expect(world.git(world.dir, "branch", "--list", "ralph/*")).toBe("");
  });

  it("ändert der Agent eine Wächter-Datei, bleibt verify rot und nichts wird gemergt", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "guard" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Wächter-Dateien") });
    expect(world.gh().prs).toHaveLength(0);
  });

  it("eine Ausnahme im Basis-Stand erlaubt genau diese Datei", async () => {
    writeFileSync(join(world.dir, ".ralph-guard-allow.json"), JSON.stringify({ "EPIC-X": ["scripts/check-x.mjs"] }));
    world.git(world.dir, "add", "-A");
    world.git(world.dir, "commit", "-q", "-m", "allow");
    world.git(world.dir, "push", "-q", "origin", "main");
    world.behave({ work: "guard" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
  });

  it("A3: ein gelockertes check:*-Skript in package.json blockt verify, ein freies Skript nicht", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "scripts" });
    expect(await (await world.start()).end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("package.json") });
    expect(world.gh().prs).toHaveLength(0);
  });

  it("A6: ein Test mit Umlaut im Pfad wird nicht still durchgelassen (quotePath)", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "weaken-umlaut" });
    expect(await (await world.start()).end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Tests geschwächt") });
  });

  it("A3: ein freies Skript (build) in package.json geht durch", async () => {
    world.behave({ work: "scripts-free" });
    expect(await (await world.start()).end()).toMatchObject({ status: "merged" });
  });

  it("A5: löscht der Agent die Epic-Datei, blockt verify (Epic-Pfad kommt aus dem Basis-Stand)", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "delepic" });
    expect(await (await world.start()).end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("epics/EPIC-X-beispiel.md") });
  });

  it("A3: .githooks/ ist geschützt", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "githooks" });
    expect(await (await world.start()).end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining(".githooks/pre-push") });
  });

  it("schwächt der Agent einen bestehenden Test, bleibt verify rot", async () => {
    world.limits.maxRepairs = 0;
    world.behave({ work: "weaken" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Tests geschwächt") });
    expect(world.gh().prs).toHaveLength(0);
  });

  const commitBase = (files: Record<string, string>) => {
    for (const [f, text] of Object.entries(files)) writeFileSync(join(world.dir, f), text);
    world.git(world.dir, "add", "-A");
    world.git(world.dir, "commit", "-q", "-m", "base");
    world.git(world.dir, "push", "-q", "origin", "main");
  };
  const GATES = JSON.stringify({ perTask: [["sh", "-c", "test ! -f src/change.txt || grep -q line src/change.txt"]] });

  it("T105.1: rotes Gate je Aufgabe öffnet sie wieder, der nächste Zug behebt es", async () => {
    commitBase({ ".ralph-gates.json": GATES });
    world.behave({ work: "gated-once" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(run.payloads("loop.info").some((p) => String(p.tasks ?? "").includes("T1.1"))).toBe(true);
    expect(readFileSync(world.agentLog, "utf8").split("\n").filter((l) => l.startsWith("work ")).length).toBeGreaterThanOrEqual(2);
  });

  it("A7: ist die Basis schon rot, meldet der Start das — der Agent bekommt keine Aufgabe", async () => {
    commitBase({ ".ralph-gates.json": JSON.stringify({ perTask: [["sh", "-c", "echo kaputt >&2; exit 1"]] }) });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Basis ist schon rot") });
    expect(existsSync(world.agentLog) ? readFileSync(world.agentLog, "utf8") : "").not.toContain("work ");
  });

  it("A7: Setup-Befehle laufen vor dem Basis-Gate, danach die Gates", async () => {
    commitBase({ ".ralph-gates.json": JSON.stringify({ setup: [["sh", "-c", "echo ok > \"$(git rev-parse --git-dir)/setup-lief\""]], perTask: [["sh", "-c", "test -f \"$(git rev-parse --git-dir)/setup-lief\""]] }) });
    expect(await (await world.start()).end()).toMatchObject({ status: "merged" });
  });

  it("T105.1: bleibt das Gate rot, endet der Lauf blockiert statt zu mergen", async () => {
    commitBase({ ".ralph-gates.json": GATES });
    world.behave({ work: "gated" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Gate je Aufgabe") });
    expect(world.gh().prs).toHaveLength(0);
  });

  it("T105.4: gesperrte Folgeaufgabe — der Lauf macht die freie Aufgabe fertig und meldet „wartet auf Mensch“", async () => {
    commitBase({ "epics/EPIC-X-beispiel.md": "# EPIC-X\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **T1.1** Erste\n- [ ] **T1.2** Zweite Deps=Mensch:ADR-0999\n\n## Akzeptanzkriterien\n\n- Erste tut etwas.\n" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(run.payloads("loop.info").some((p) => String(p.waiting ?? "").includes("T1.2"))).toBe(true);
  });
});
