import { describe, expect, it, vi } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { URL } from "node:url";
import { load } from "js-yaml";
import { closeResolved, githubApi, pipelineSha, reportFailures, resolvePipeline, syncPipeline } from "./ci-pipeline.mjs";

const run = { id: 42, run_attempt: 1, name: "nightly", event: "schedule", conclusion: "failure", head_sha: "abc", head_branch: "main", html_url: "https://github.com/a/b/actions/runs/42", workflow_id: 7, created_at: "2026-11-30T13:04:50Z", updated_at: "2026-11-30T13:42:00Z" };
const job = { name: "e2e-shards (2)", conclusion: "failure", html_url: `${run.html_url}/job/2` };
const marker = "<!-- ancientvoid-nightly:nightly -->";
const endMarker = "<!-- /ancientvoid-nightly -->";
const fixture = (name) => join(import.meta.dirname, "fixtures", "ci-pipeline", name);
// Berichtsartefakte wie actions/download-artifact sie ablegt: <Verzeichnis>/<Artefakt>/<Datei>.
function reportDir() {
  const dir = mkdtempSync(join(tmpdir(), "ancientvoid-ci-reports-"));
  cpSync(fixture("e2e-junit.xml"), join(dir, "e2e-report-shard-2", "test-results", "e2e-junit.xml"), { recursive: true });
  cpSync(fixture("vitest-junit.xml"), join(dir, "vitest-junit", "vitest-junit.xml"), { recursive: true });
  cpSync(fixture("e2e-junit-retries.xml"), join(dir, "e2e-report-shard-3", "test-results", "e2e-junit.xml"), { recursive: true });
  return dir;
}
const noReports = () => mkdtempSync(join(tmpdir(), "ancientvoid-ci-reports-leer-"));
// Antwortet in fester Reihenfolge und scheitert laut bei jedem unerwarteten Aufruf.
function scripted(...steps) {
  const api = vi.fn(async (method, path, body) => {
    const [wantMethod, wantPath, reply] = steps.shift() ?? [];
    const ok = wantMethod === method && (wantPath instanceof RegExp ? wantPath.test(path) : wantPath === path);
    if (reply instanceof Error) throw reply;
    if (!ok) throw new Error(`unerwarteter API-Aufruf ${method} ${path} (erwartet: ${wantMethod} ${wantPath}), Body: ${JSON.stringify(body)}`);
    return typeof reply === "function" ? reply(body) : reply;
  });
  api.pending = () => steps.length;
  return api;
}
const jobs = (list) => ["GET", /^actions\/runs\/\d+\/jobs/, { jobs: list }];
const issues = (list) => ["GET", /^issues\?state=open/, list];
const runs = (list) => ["GET", /^actions\/workflows\/7\/runs\?status=completed/, { workflow_runs: list }];
const prior = (id, conclusion) => ({ id, conclusion });

describe("pipeline branch", () => {
  it("resolves a frozen test SHA without requiring write access", async () => {
    const api = vi.fn().mockResolvedValue({ object: { sha: "frozen" } });
    expect(await pipelineSha(api)).toBe("frozen");
    expect(api.mock.calls).toEqual([["GET", "git/ref/heads/ci/full-suite"]]);
    await expect(pipelineSha(vi.fn().mockRejectedValue(new Error("missing branch")))).rejects.toThrow("missing branch");
  });
  it("creates a missing branch at main, without swallowing permission errors", async () => {
    const api = vi.fn().mockResolvedValueOnce({ object: { sha: "abc" } }).mockRejectedValueOnce(Object.assign(new Error(), { status: 404 })).mockResolvedValueOnce({});
    expect(await syncPipeline(api)).toBe("abc");
    expect(api).toHaveBeenLastCalledWith("POST", "git/refs", { ref: "refs/heads/ci/full-suite", sha: "abc" });
    const denied = vi.fn().mockResolvedValueOnce({ object: { sha: "abc" } }).mockRejectedValueOnce(Object.assign(new Error("denied"), { status: 403 }));
    await expect(syncPipeline(denied)).rejects.toThrow("denied");
    expect(denied).toHaveBeenCalledTimes(2);
  });
  it("fast-forwards and fails loudly on divergence", async () => {
    const api = vi.fn().mockResolvedValueOnce({ object: { sha: "new" } }).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("diverged"));
    await expect(syncPipeline(api)).rejects.toThrow("diverged");
    expect(api).toHaveBeenLastCalledWith("PATCH", "git/refs/heads/ci/full-suite", { sha: "new", force: false });
  });
  it("resolve liefert sofort, wenn der Testbranch auf main steht", async () => {
    // Reihenfolge je Durchlauf: main, Testbranch.
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValueOnce({ object: { sha: "head" } }); // ci/full-suite
    expect(await resolvePipeline(api, { sleep: vi.fn() })).toBe("head");
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("resolve wartet, bis ein laufender Sync den Testbranch nachgezogen hat", async () => {
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValueOnce({ object: { sha: "alt" } }) // ci/full-suite: noch beim Vorgaenger
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValueOnce({ object: { sha: "head" } }); // ci/full-suite nach dem Sync
    const sleep = vi.fn();
    expect(await resolvePipeline(api, { sleep })).toBe("head");
    expect(api).toHaveBeenCalledTimes(4);
    expect(sleep).toHaveBeenCalledTimes(1);
  });
  it("resolve zieht den Testbranch selbst nach, wenn pipeline-sync hinterherläuft (BUG-0419)", async () => {
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValueOnce({ object: { sha: "alt" } }) // ci/full-suite: hinter main
      .mockResolvedValueOnce({ object: { sha: "head" } }) // syncPipeline: main
      .mockResolvedValueOnce({ object: { sha: "alt" } }) // syncPipeline: ci/full-suite existiert
      .mockResolvedValueOnce({}) // syncPipeline: PATCH auf head
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValueOnce({ object: { sha: "head" } }); // ci/full-suite nach dem Nachziehen
    expect(await resolvePipeline(api, { catchUp: true, sleep: vi.fn() })).toBe("head");
    expect(api.mock.calls.filter(([method]) => method === "PATCH")).toHaveLength(1);
  });
  it("resolve scheitert laut, wenn der Sync nach Fristablauf fehlt", async () => {
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "head" } }) // main
      .mockResolvedValue({ object: { sha: "alt" } }); // ci/full-suite bleibt alt
    await expect(resolvePipeline(api, { waitMs: 0, sleep: vi.fn() })).rejects.toThrow("liegt hinter main");
  });
  it("resolve folgt einem main, das während des Wartens nachzieht (BUG-0393)", async () => {
    // Poll 1: Testbranch steht hinter main A; dann zieht main auf B und der Sync folgt bis B.
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "aaaa1111" } }) // main A
      .mockResolvedValueOnce({ object: { sha: "aaaa0000" } }) // ci/full-suite: hinter A
      .mockResolvedValueOnce({ object: { sha: "bbbb2222" } }) // main B
      .mockResolvedValueOnce({ object: { sha: "bbbb2222" } }); // ci/full-suite: auf B
    expect(await resolvePipeline(api, { waitMs: 1_000, sleep: async () => {} })).toBe("bbbb2222");
  });
  it("resolve scheitert auch bei nachziehendem main, wenn der Testbranch wirklich hinterläuft", async () => {
    const api = vi.fn()
      .mockResolvedValueOnce({ object: { sha: "aaaa1111" } }) // main A
      .mockResolvedValueOnce({ object: { sha: "aaaa0000" } }) // ci/full-suite
      .mockResolvedValueOnce({ object: { sha: "bbbb2222" } }) // main B
      .mockResolvedValue({ object: { sha: "bbbb1111" } }); // ci/full-suite: bleibt vor B
    // Gesteuerte Uhr: der eine Warteschritt lässt die Frist ablaufen, der zweite Durchlauf steht vor dem Wurf.
    vi.useFakeTimers();
    vi.setSystemTime(0);
    try {
      await expect(resolvePipeline(api, { waitMs: 5_000, stepMs: 5_000, sleep: async () => vi.setSystemTime(5_000) })).rejects.toThrow("ci/full-suite (bbbb1111) liegt hinter main (bbbb2222)");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("pipeline-sync bleibt beim Job-Ticket", () => {
  it("also reports sync failures without colliding with full-suite bugs", async () => {
    const api = vi.fn().mockResolvedValueOnce({ jobs: [job] }).mockResolvedValueOnce([]).mockResolvedValueOnce({ number: 20 });
    expect(await reportFailures(api, { ...run, name: "pipeline-sync", event: "push" })).toEqual([20]);
    const [method, path, issue] = api.mock.calls[2];
    expect([method, path]).toEqual(["POST", "issues"]);
    expect(issue.title).toBe("CI-Bug: pipeline-sync / e2e-shards (2)");
    expect(issue.body).toContain("<!-- ancientvoid-nightly:pipeline-sync/e2e-shards (2) -->");
    expect(issue.body).toContain("Reproduktion:");
  });
});

describe("nightly Lauf-Ticket (EPIC-P94 T94.3)", () => {
  it("öffnet genau ein Ticket je Lauf: Titel, Marker, SHA, Laufzeit, Job-Tabelle, Reproduktion", async () => {
    const k8 = { name: "k8", conclusion: "timed_out", html_url: `${run.html_url}/job/5` };
    const api = scripted(jobs([job, { name: "lint", conclusion: "success" }, k8]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    expect(await reportFailures(api, run, { reportDir: noReports() })).toEqual([17]);
    const issue = api.mock.calls[3][2];
    expect(issue.title).toBe("CI-Bug: nightly");
    expect(issue.labels).toEqual(["bug", "type: ci-bug"]);
    const [before, block, ...after] = issue.body.split(marker);
    expect(block).toContain(endMarker);
    expect(issue.body.startsWith(marker)).toBe(true);
    expect(issue.body.trim().endsWith(endMarker)).toBe(true);
    expect([before.trim(), after.join("").trim()]).toEqual(["", ""]);
    expect(block).toContain("<!-- run:42:1 -->");
    expect(block).toContain(`[Lauf und Artefakte](${run.html_url})`);
    expect(block).toContain("Commit: abc");
    expect(block).toContain("37 min");
    expect(block).toContain("**1. roter Lauf in Folge**");
    const table = block.slice(block.indexOf("| Job |"), block.indexOf("\n\n", block.indexOf("| Job |")));
    expect(table).toContain(`| [e2e-shards (2)](${job.html_url}) | failure |`);
    expect(table).toContain(`| [k8](${k8.html_url}) | timed_out |`);
    expect(table).not.toContain("lint");
    expect(block).toContain("Reproduktion:");
  });

  it("listet je rotem E2E-/Vitest-Job die Spec-Dateien mit Zählern und die fehlgeschlagenen Tests — gelesen aus den Artefakten", async () => {
    const vitest = { name: "vitest-full", conclusion: "failure", html_url: `${run.html_url}/job/6` };
    const api = scripted(jobs([job, vitest]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    await reportFailures(api, run, { reportDir: reportDir() });
    const body = api.mock.calls[3][2].body;
    expect(body).toContain("| Job | Ergebnis | Tests | Spec-Dateien |");
    expect(body).toContain(`| [e2e-shards (2)](${job.html_url}) | failure | 1 | 1 |`);
    expect(body).toContain(`| [vitest-full](${vitest.html_url}) | failure | 1 | 1 |`);
    expect(body).toContain("### [e2e-shards (2)](");
    expect(body).toContain("### [vitest-full](");
    expect(body).toContain("| Spec-Datei | fehlgeschlagen | flaky | übersprungen |");
    expect(body).toContain("| `breiten.spec.ts` | 1 | 0 | 0 |");
    expect(body).toContain("| `packages/core/test/logger.test.ts` | 1 | 0 | 0 |");
    // Dateien mit nur bestandenen oder übersprungenen Tests sind keine rote Spec-Datei.
    expect(body).not.toContain("android-device.spec.ts");
    expect(body).not.toContain("companion.test.ts");
    expect(body).toContain("`breiten.spec.ts:80:3` › Vier Breiten (EPIC-P43 AC-P43-6 / EPIC-P50 T50.6) › Start, Session und Nyx-Blatt: nichts ragt heraus, Ziele groß genug @tablet @desktop (mobile)");
    expect(body).toContain("<!-- specs:[\"breiten.spec.ts\",\"packages/core/test/logger.test.ts\"] -->");
  });

  it("zählt flaky Tests aus dem includeRetries-Bericht: Zähler je Spec-Datei, Testname mit „· flaky“", async () => {
    const probe = { name: "e2e-shards (3)", conclusion: "failure", html_url: `${run.html_url}/job/3` };
    const api = scripted(jobs([probe]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    await reportFailures(api, run, { reportDir: reportDir() });
    const body = api.mock.calls[3][2].body;
    expect(body).toContain(`| [e2e-shards (3)](${probe.html_url}) | failure | 1 | 1 |`);
    expect(body).toContain("| `_zz-flaky-probe.spec.ts` | 1 | 1 | 0 |");
    expect(body).toContain("- `_zz-flaky-probe.spec.ts:5:1` › failing probe (mobile)");
    expect(body).toContain("- `_zz-flaky-probe.spec.ts` › flaky probe (mobile) · flaky");
    expect(body).not.toContain("clean probe");
  });

  it("führt unter jedem fehlgeschlagenen Test die Meldung als Fortsetzungszeile — maskiert Tokens, wiederholt ohne Duplikat", async () => {
    const dir = noReports();
    mkdirSync(join(dir, "vitest-junit"), { recursive: true });
    writeFileSync(join(dir, "vitest-junit", "vitest-junit.xml"), `<testsuites name="vitest" tests="3" failures="2"><testsuite name="s.test.ts" hostname="runner" tests="3" failures="2">
      <testcase name="a" classname="s.test.ts"><failure message="AssertionError: expected 1 to be 2&#10;  at s.test.ts:5:1"/></testcase>
      <testcase name="b" classname="s.test.ts"><failure>token ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ und &#60;!-- specs:[] --&#62;</failure></testcase>
      <testcase name="ok" classname="s.test.ts"/>
    </testsuite></testsuites>`);
    const vitest = { name: "vitest-full", conclusion: "failure", html_url: `${run.html_url}/job/6` };
    const make = async (api) => {
      expect(await reportFailures(api, run, { reportDir: dir })).toEqual([17]);
      return api.mock.calls[3][2].body;
    };
    const first = await make(scripted(jobs([vitest]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]));
    const section = first.slice(first.indexOf("| Spec-Datei |"), first.indexOf("Reproduktion:"));
    expect(section).toBe(
      "| Spec-Datei | fehlgeschlagen | flaky | übersprungen |\n|---|---|---|---|\n| `s.test.ts` | 2 | 0 | 0 |\n\n"
      + "- `s.test.ts` › a\n  AssertionError: expected 1 to be 2 at s.test.ts:5:1\n"
      + "- `s.test.ts` › b\n  token [redacted] und &lt;!-- specs:[] -->\n\n",
    );
    expect(first).not.toContain("ghp_");
    // Redelivery desselben Laufs mit denselben Daten: der verwaltete Block wird ersetzt, nicht ergänzt.
    const replay = scripted(jobs([vitest]), runs([prior(42, "failure")]), issues([{ number: 17, body: first }]));
    expect(await reportFailures(replay, run, { reportDir: dir })).toEqual([17]);
    expect(replay.mock.calls.map((call) => call[0] + " " + call[1]).join("; ")).toBe("GET actions/runs/42/jobs?filter=latest&per_page=100&page=1; GET actions/workflows/7/runs?status=completed&per_page=50; GET issues?state=open&labels=bug&per_page=100&page=1");
  });

  it("unterscheidet ein fehlendes Berichtsartefakt von einem Parse-Fehler und nennt den Fehler", async () => {
    const dir = noReports();
    mkdirSync(join(dir, "vitest-junit"), { recursive: true });
    const vitest = { name: "vitest-full", conclusion: "failure", html_url: `${run.html_url}/job/6` };
    const missingOf = async () => {
      const api = scripted(jobs([vitest]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
      await reportFailures(api, run, { reportDir: dir });
      return api.mock.calls[3][2].body.match(/Berichtsartefakt `vitest-junit` (.*) — keine/)[1];
    };
    expect(await missingOf()).toMatch(/^fehlt \(ENOENT: no such file or directory, open '.*vitest-junit\.xml'\)$/);
    writeFileSync(join(dir, "vitest-junit", "vitest-junit.xml"), "<testsuites><testsuite><testcase></testsuites>");
    expect(await missingOf()).toBe("nicht lesbar (kein gültiges JUnit: 1× <testsuite> gegenüber 0× </testsuite>)");
  });

  it("nennt ein fehlendes Berichtsartefakt ausdrücklich — und nur bei roten Jobs, ohne Zurückfallen auf die Job-Ebene", async () => {
    const dir = reportDir();
    const empty = { name: "e2e-shards (4)", conclusion: "failure", html_url: `${run.html_url}/job/4` };
    mkdirSync(join(dir, "e2e-report-shard-4", "test-results"), { recursive: true });
    writeFileSync(join(dir, "e2e-report-shard-4", "test-results", "e2e-junit.xml"), '<testsuites name="e2e" tests="0"></testsuites>');
    const api = scripted(jobs([job, empty]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    await reportFailures(api, run, { reportDir: dir });
    const body = api.mock.calls[3][2].body;
    expect(body).toContain("Berichtsartefakt `e2e-report-shard-4` fehlt oder enthält keinen Test — keine Testliste für diesen Lauf.");
    expect(body).not.toContain("| `_zz-flaky-probe.spec.ts`");
    expect(body).toContain("| `breiten.spec.ts` | 1 | 0 | 0 |");
    expect(body).toMatch(/\| \[e2e-shards \(4\)\]\([^)]*\) \| failure \| — \|/);
  });

  it("ohne Artefakt-Verzeichnis bleibt das Ticket nicht aus: jeder rote E2E-Job nennt das fehlende Artefakt", async () => {
    const api = scripted(jobs([job]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    expect(await reportFailures(api, run)).toEqual([17]);
    expect(api.mock.calls[3][2].body).toContain("Berichtsartefakt `e2e-report-shard-2` fehlt — keine Testliste für diesen Lauf.");
    expect(api.mock.calls[3][2].body).toContain("<!-- specs:[] -->");
  });

  it("zählt rote Läufe in Folge zurück, überspringt abgebrochene und stoppt beim letzten grünen Lauf", async () => {
    const history = [prior(50, "cancelled"), prior(42, "failure"), prior(41, "timed_out"), prior(40, "cancelled"), prior(39, "startup_failure"), prior(38, "success"), prior(37, "failure")];
    const api = scripted(jobs([job]), runs(history), issues([]), ["POST", "issues", { number: 17 }]);
    await reportFailures(api, run, { reportDir: noReports() });
    expect(api.mock.calls[1][1]).toBe("actions/workflows/7/runs?status=completed&per_page=50");
    expect(api.mock.calls[3][2].body).toContain("**3. rote Läufe in Folge**");
  });

  it("sagt den Zähler als unbekannt, statt eine falsche Zahl zu raten", async () => {
    for (const [page, note] of [
      [[prior(50, "failure"), prior(49, "failure")], "Zähler unbekannt (Lauf nicht unter den jüngsten 50 Läufen)"],
      [new Error("GitHub GET runs: HTTP 502"), "Zähler unbekannt (Laufliste nicht lesbar: GitHub GET runs: HTTP 502)"],
    ]) {
      const api = scripted(jobs([job]), Array.isArray(page) ? runs(page) : ["GET", /workflows/, page], issues([]), ["POST", "issues", { number: 17 }]);
      await reportFailures(api, run, { reportDir: noReports() });
      expect(api.mock.calls[3][2].body).toContain(note);
    }
  });

  it("nutzt run_duration_ms, wenn die API ihn liefert", async () => {
    const api = scripted(jobs([job]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 17 }]);
    await reportFailures(api, { ...run, run_duration_ms: 1_410_000 }, { reportDir: noReports() });
    expect(api.mock.calls[3][2].body).toContain("24 min");
  });

  it("aktualisiert das offene Ticket und kommentiert, wenn sich die Liste der roten Spec-Dateien ändert", async () => {
    const old = `Akte BUG-0001: breiten\n${marker}\n<!-- run:41:1 -->\n<!-- specs:["breiten.spec.ts","alt.spec.ts"] -->\nalt\n${endMarker}\nTriage: breiten gehört zu BUG-0001`;
    const api = scripted(jobs([job, { name: "vitest-full", conclusion: "failure", html_url: `${run.html_url}/job/6` }]), runs([prior(42, "failure"), prior(41, "failure")]), issues([{ number: 17, body: old }]), ["PATCH", "issues/17", {}], ["POST", "issues/17/comments", {}]);
    expect(await reportFailures(api, run, { reportDir: reportDir() })).toEqual([17]);
    expect(api.pending()).toBe(0);
    const updated = api.mock.calls[3][2].body;
    expect(updated.startsWith("Akte BUG-0001: breiten\n")).toBe(true);
    expect(updated.endsWith("Triage: breiten gehört zu BUG-0001")).toBe(true);
    expect(updated).not.toContain("alt");
    expect(updated).toContain("<!-- run:42:1 -->");
    expect(api.mock.calls[4][2].body).toBe(`Rote Spec-Dateien geändert (Lauf ${run.html_url}): +packages/core/test/logger.test.ts, −alt.spec.ts`);
  });

  it("kommentiert nicht bei unveränderter Liste — nur der Zähler im Body wächst", async () => {
    const make = async () => {
      const create = scripted(jobs([job]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", (issue) => ({ number: 17, body: issue.body })]);
      const first = await reportFailures(create, run, { reportDir: reportDir() });
      const update = scripted(jobs([job]), runs([prior(43, "failure"), prior(42, "failure")]), issues([{ number: 17, body: create.mock.calls[3][2].body }]), ["PATCH", "issues/17", {}]);
      const next = { ...run, id: 43, html_url: "https://github.com/a/b/actions/runs/43" };
      expect(await reportFailures(update, next, { reportDir: reportDir() })).toEqual(first);
      expect(update.pending()).toBe(0);
      return [create.mock.calls[3][2].body, update.mock.calls[3][2].body];
    };
    const [before, after] = await make();
    expect(before).toContain("**1. roter Lauf in Folge**");
    expect(after).toContain("**2. rote Läufe in Folge**");
    expect(after).toContain("<!-- run:43:1 -->");
  });

  it("ist idempotent bei Redelivery desselben Laufs und Versuchs: kein PATCH, kein Kommentar", async () => {
    const existing = `${marker}\n<!-- run:42:1 -->\n<!-- specs:["x.spec.ts"] -->\nStand\n${endMarker}`;
    const api = scripted(jobs([job]), runs([prior(42, "failure")]), issues([{ number: 17, body: existing }]));
    expect(await reportFailures(api, run, { reportDir: reportDir() })).toEqual([17]);
    expect(api.pending()).toBe(0);
  });

  it("ergänzt bei Redelivery einen inzwischen lesbaren Bericht", async () => {
    const vitest = { name: "vitest-full", conclusion: "failure", html_url: `${run.html_url}/job/6` };
    const history = runs([prior(42, "failure")]);
    const create = scripted(jobs([job, vitest]), history, issues([]), ["POST", "issues", { number: 17 }]);
    const dir = reportDir();
    const partial = noReports();
    cpSync(join(dir, "e2e-report-shard-2"), join(partial, "e2e-report-shard-2"), { recursive: true });
    await reportFailures(create, run, { reportDir: partial });
    const existing = create.mock.calls[3][2].body;
    expect(existing).toMatch(/Berichtsartefakt `vitest-junit` fehlt \(ENOENT/);
    const replay = scripted(jobs([job, vitest]), history, issues([{ number: 17, body: existing }]), ["PATCH", "issues/17", {}], ["POST", "issues/17/comments", {}]);
    await reportFailures(replay, run, { reportDir: dir });
    expect(replay.pending()).toBe(0);
    expect(replay.mock.calls[3][2].body).toContain("packages/core/test/logger.test.ts");
  });

  it("ignoriert success, cancellation and PR workflows", async () => {
    const api = vi.fn();
    for (const override of [{ conclusion: "success" }, { conclusion: "cancelled" }, { event: "pull_request" }, { name: "ci" }]) expect(await reportFailures(api, { ...run, ...override })).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });
  it("paginates jobs and issues before deciding whether to create a bug", async () => {
    const api = scripted(jobs(Array.from({ length: 100 }, () => ({ name: "lint", conclusion: "success" }))), jobs([job]), runs([prior(42, "failure")]), issues(Array.from({ length: 100 }, () => ({ body: "unrelated" }))), issues([{ number: 17, body: `${marker}\n<!-- run:41:1 -->\n<!-- specs:["breiten.spec.ts"] -->\n${endMarker}` }]), ["PATCH", "issues/17", {}]);
    expect(await reportFailures(api, run, { reportDir: reportDir() })).toEqual([17]);
    expect(api.mock.calls[1][1]).toContain("page=2");
    expect(api.mock.calls[4][1]).toContain("page=2");
    expect(api.mock.calls[5][0]).toBe("PATCH");
    expect(api.pending()).toBe(0);
  });
  it("reports workflow startup failures even when no job could start", async () => {
    const api = scripted(jobs([]), runs([prior(42, "startup_failure")]), issues([]), ["POST", "issues", { number: 18 }]);
    expect(await reportFailures(api, { ...run, conclusion: "startup_failure" })).toEqual([18]);
    expect(api.mock.calls[3][2].title).toBe("CI-Bug: nightly");
    expect(api.mock.calls[3][2].body).toContain("workflow startup");
    expect(api.mock.calls[3][2].body).toContain("startup_failure");
  });
  it("meldet den Aggregations-Job e2e nicht neben roten Shards — die Shards nennen den Befund", async () => {
    const shard = { ...job, name: "e2e-shards (3)" };
    const aggregate = { name: "e2e", conclusion: "failure", html_url: `${run.html_url}/job/4` };
    const api = scripted(jobs([shard, aggregate, { name: "k8", conclusion: "success" }]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 21 }]);
    expect(await reportFailures(api, run)).toEqual([21]);
    const body = api.mock.calls[3][2].body;
    expect(body).toContain("e2e-shards (3)");
    expect(body).not.toContain("| e2e |");
  });
  it("meldet den Aggregations-Job, wenn alle Shards grün sind", async () => {
    const api = scripted(jobs([{ name: "e2e-shards (1)", conclusion: "success" }, redJob]), runs([prior(42, "failure")]), issues([]), ["POST", "issues", { number: 22 }]);
    expect(await reportFailures(api, run)).toEqual([22]);
    expect(api.mock.calls[3][2].body).toContain(`| [e2e](${redJob.html_url}) | failure |`);
  });
  it("fails on API errors without exposing the token or response body", async () => {
    const request = vi.fn().mockResolvedValue({ ok: false, status: 403 });
    await expect(githubApi("private-token", "a/b", request)("POST", "issues", {})).rejects.toThrow("HTTP 403");
  });
});

const greenRun = { ...run, id: 43, conclusion: "success", head_sha: "def", html_url: "https://github.com/a/b/actions/runs/43", created_at: "2026-11-30T19:04:50Z", updated_at: "2026-11-30T19:42:00Z" };
const greenJob = { name: "e2e-shards (2)", conclusion: "success", html_url: `${greenRun.html_url}/job/2` };
const redJob = { name: "e2e", conclusion: "failure", html_url: `${greenRun.html_url}/job/3` };
const runTicket = { number: 40, body: `${marker}\n<!-- run:42:1 -->\n${endMarker}` };
describe("closeResolved (EPIC-P71 auto-close)", () => {
  it("closes open CI bugs whose job went green, with run/SHA/job evidence", async () => {
    const issue = { number: 17, body: "<!-- ancientvoid-nightly:e2e-shards (2) -->\n<!-- run:42:1 -->\nold report\n<!-- /ancientvoid-nightly -->" };
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob, redJob] }).mockResolvedValueOnce([issue]).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    expect(await closeResolved(api, greenRun)).toEqual([17]);
    expect(api.mock.calls[2].slice(0, 2)).toEqual(["POST", "issues/17/comments"]);
    expect(api.mock.calls[2][2].body).toContain("e2e-shards (2)");
    expect(api.mock.calls[2][2].body).toContain("def");
    expect(api.mock.calls[2][2].body).toContain(`${greenRun.html_url}/job/2`);
    expect(api.mock.calls[3].slice(0, 2)).toEqual(["PATCH", "issues/17"]);
    expect(api.mock.calls[3][2].state).toBe("closed");
  });
  it("keeps bugs of still-red jobs and of other workflows open for reportFailures", async () => {
    const issues = [{ number: 18, body: "<!-- ancientvoid-nightly:e2e -->" }, { number: 21, body: "<!-- ancientvoid-nightly:pipeline-sync/e2e -->" }];
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob, redJob] }).mockResolvedValueOnce(issues);
    expect(await closeResolved(api, greenRun)).toEqual([]);
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("schließt das Lauf-Ticket erst mit einem komplett grünen Lauf — mit Lauf-, SHA- und Re-Open-Evidenz", async () => {
    const api = scripted(jobs([greenJob, { name: "k8", conclusion: "success" }]), issues([runTicket]), ["POST", "issues/40/comments", {}], ["PATCH", "issues/40", {}]);
    expect(await closeResolved(api, greenRun)).toEqual([40]);
    const evidence = api.mock.calls[2][2].body;
    expect(evidence).toContain("ist in diesem Lauf komplett grün");
    expect(evidence).toContain(`Run: ${greenRun.html_url} (ID 43, Versuch 1)`);
    expect(evidence).toContain("Commit: def");
    expect(evidence).toContain(`gh issue reopen 40`);
    expect(api.mock.calls[3][2]).toEqual({ state: "closed", state_reason: "completed" });
  });
  it("lässt das Lauf-Ticket offen, solange auch nur ein Job rot ist — es ist kein verwaistes Job-Ticket", async () => {
    const partly = { ...greenRun, conclusion: "failure" };
    const api = scripted(jobs([greenJob, redJob]), issues([runTicket]));
    expect(await closeResolved(api, partly)).toEqual([]);
    expect(api.pending()).toBe(0);
  });
  it("schließt Tickets von Jobs, die der Lauf nicht mehr kennt — mit Evidenz", async () => {
    const issue = { number: 30, created_at: "2026-11-20T00:00:00Z", body: "<!-- ancientvoid-nightly:loadtest -->" };
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce([issue]).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    expect(await closeResolved(api, { ...greenRun, created_at: "2026-11-21T00:00:00Z" })).toEqual([30]);
    expect(api.mock.calls[2][2].body).toContain("loadtest");
    expect(api.mock.calls[2][2].body).toContain("existiert in diesem Lauf nicht mehr");
    expect(api.mock.calls[3].slice(0, 2)).toEqual(["PATCH", "issues/30"]);
    expect(api.mock.calls[3][2].state).toBe("closed");
  });
  it("lässt Tickets zu, wenn der Lauf älter ist als das Ticket, fremde Workflows oder der Startup-Fall", async () => {
    const issues = [
      { number: 31, created_at: "2026-11-22T00:00:00Z", body: "<!-- ancientvoid-nightly:loadtest -->" },
      { number: 32, created_at: "2026-11-01T00:00:00Z", body: "<!-- ancientvoid-nightly:pipeline-sync/sync -->" },
      { number: 33, created_at: "2026-11-01T00:00:00Z", body: "<!-- ancientvoid-nightly:workflow startup -->" },
    ];
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce(issues);
    expect(await closeResolved(api, { ...greenRun, conclusion: "failure", created_at: "2026-11-21T00:00:00Z" })).toEqual([]);
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("fetches no issues when no job is green", async () => {
    const api = vi.fn().mockResolvedValueOnce({ jobs: [redJob] });
    expect(await closeResolved(api, { ...greenRun, conclusion: "failure" })).toEqual([]);
    expect(api).toHaveBeenCalledTimes(1);
  });
  it("ignores cancelled runs, PR runs and non-nightly workflows", async () => {
    const api = vi.fn();
    for (const override of [{ conclusion: "cancelled" }, { event: "pull_request" }, { name: "pipeline-sync" }]) expect(await closeResolved(api, { ...greenRun, ...override })).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });
  it("is idempotent on redelivery: already closed issues are not listed anymore", async () => {
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce([]);
    expect(await closeResolved(api, greenRun)).toEqual([]);
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("closes workflow-startup bugs only once the whole run is green", async () => {
    const issue = { number: 19, body: "<!-- ancientvoid-nightly:workflow startup -->" };
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce([issue]);
    expect(await closeResolved(api, { ...greenRun, conclusion: "failure" })).toEqual([]);
    expect(api).toHaveBeenCalledTimes(2);
    const replay = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce([issue]).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    expect(await closeResolved(replay, greenRun)).toEqual([19]);
    expect(replay.mock.calls[2][2].body).toContain("workflow startup");
  });
  it("paginates issues before closing anything", async () => {
    const issue = { number: 17, body: "<!-- ancientvoid-nightly:e2e-shards (2) -->" };
    const api = vi.fn().mockResolvedValueOnce({ jobs: [greenJob] }).mockResolvedValueOnce(Array.from({ length: 100 }, () => ({ body: "unrelated" }))).mockResolvedValueOnce([issue]).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    expect(await closeResolved(api, greenRun)).toEqual([17]);
    expect(api.mock.calls[2][1]).toContain("page=2");
    expect(api.mock.calls[3][0]).toBe("POST");
  });
});

describe("workflow routing and permissions", () => {
  const workflow = (name) => load(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
  it("e2e-pr entscheidet ohne continue-on-error — Required seit 14.12.2026; die Shards behalten es (EPIC-P94 T94.8, ADR-0134)", () => {
    const ci = workflow("ci");
    expect(ci.jobs["e2e-pr"]["continue-on-error"]).toBeUndefined();
    expect(ci.jobs["e2e-pr-shards"]["continue-on-error"]).toBe(true);
  });
  it("fährt E2E nicht mehr auf PRs nach main, nur auf release/** — main prüft der Nightly (ADR-0169)", () => {
    const ci = workflow("ci");
    // Nur dieser eine Job trägt die Bedingung; Shards und Aggregat hängen an ihm und fallen mit ihm auf SKIPPED.
    expect(ci.jobs["e2e-scope"].if).toBe("github.event_name == 'push' || startsWith(github.base_ref, 'release/')");
    expect(ci.jobs["e2e-pr-shards"].needs).toBe("e2e-scope");
    expect(ci.jobs["e2e-pr"].needs).toContain("e2e-scope");
    expect(ci.jobs.verify.if).toBeUndefined();
    // Ohne den PR-Lauf ist der Nightly der einzige Spec-Lauf für main: er darf nicht wegfallen.
    const full = workflow("nightly");
    expect(full.on.schedule.length).toBeGreaterThan(0);
    expect(full.jobs["e2e-shards"].if).toBeUndefined();
    expect(full.jobs.e2e.needs).toContain("e2e-shards");
    expect(workflow("nightly-bugs").on.workflow_run.workflows).toContain("nightly");
  });
  it("spiegelt die Retarget-Checks unter den Namen des Rulesets und nur dort mit checks: write (BUG-0411)", () => {
    const retarget = workflow("ci-retarget");
    expect(Object.keys(retarget.jobs)).toEqual(["retarget", "spiegel"]);
    expect(retarget.jobs.retarget.uses).toBe("./.github/workflows/ci.yml");
    expect(retarget.permissions).toEqual({ contents: "read" });
    expect(retarget.jobs.retarget.permissions).toBeUndefined();
    const { spiegel } = retarget.jobs;
    expect(spiegel.needs).toBe("retarget");
    expect(spiegel["if"]).toBe(`always() && ${retarget.jobs.retarget["if"]}`);
    expect(spiegel.permissions).toEqual({ contents: "read", "checks": "write" });
    expect(spiegel.steps.at(-1).run).toBe("node scripts/retarget-spiegel.mjs");
  });
  it("routes main pushes to an independent short sync, never behind the full suite", () => {
    const sync = workflow("pipeline-sync");
    const full = workflow("nightly");
    expect(sync.on.push.branches).toEqual(["main"]);
    expect(full.on).not.toHaveProperty("push");
    expect(sync.concurrency.group).not.toBe(full.concurrency.group);
    expect(Object.keys(sync.jobs)).toEqual(["sync"]);
    expect(sync.jobs.sync.needs).toBeUndefined();
  });
  it("syncs on a timer too: merges made by the auto-merge workflows fire no push (BUG-0372)", () => {
    const { schedule } = workflow("pipeline-sync").on;
    expect(schedule).toHaveLength(1);
    const [minute, ...rest] = schedule[0].cron.trim().split(/\s+/);
    // Nur diese eine Form: "<Anfang>-59/<Abstand> * * * *", Abstand höchstens 15 Minuten.
    const takt = /^(\d+)-59\/(\d+)$/.exec(minute);
    expect(takt, 'Takt der Form "3-59/10 * * * *"').not.toBeNull();
    expect(rest).toEqual(["*", "*", "*", "*"]);
    expect(Number(takt[2])).toBeLessThanOrEqual(15);
  });
  it("builds the Echoes demo once on shard one and uploads it after the browser tests", () => {
    const { steps } = workflow("nightly").jobs["e2e-shards"];
    const build = steps.findIndex((step) => step.run?.includes("run build:demo"));
    const browser = steps.findIndex((step) => step.run?.includes("npm run test:e2e -- --shard="));
    const uploads = steps.filter((step) => step.with?.name === "echoes-demo");
    expect(build).toBeGreaterThanOrEqual(0);
    expect(steps[build].if).toBe("matrix.shard == 1");
    expect(browser).toBeGreaterThan(build);
    expect(steps[browser].env.DEMO_REUSE).toContain("matrix.shard == 1");
    expect(uploads).toHaveLength(1);
    expect(steps.indexOf(uploads[0])).toBeGreaterThan(browser);
    expect(uploads[0]).toMatchObject({
      if: "matrix.shard == 1",
      uses: expect.stringMatching(/^actions\/upload-artifact@/),
      with: { path: "apps/pwa/dist-demo/", "if-no-files-found": "error" },
    });
  });
  it("retries the system tools install once in every job that installs them (BUG-0373)", () => {
    // APT on the runner sometimes fails with exit code 100 before any test ran (PR #1009, nightly 48619815470).
    for (const name of ["ci", "nightly"]) {
      const steps = Object.values(workflow(name).jobs).flatMap((job) => job.steps ?? []).filter((step) => step.name === "System-Werkzeuge");
      expect(steps.length, name).toBeGreaterThan(0);
      for (const step of steps) {
        // Definition, erster Versuch, einmaliger Neuversuch.
        expect(step.run.match(/install_system_tools/g), `${name}: Schritt ohne Wiederholung`).toHaveLength(3);
      }
    }
  });
  it("keeps full-suite code read-only and reports sync errors from trusted code", () => {
    const full = workflow("nightly");
    expect(full.permissions).toEqual({ contents: "read" });
    // BUG-0419: nur prepare (vertrauenswürdiger Code von main, keine Tests) darf den Testbranch nachziehen.
    expect(full.jobs.prepare.permissions).toEqual({ contents: "write" });
    for (const [name, job] of Object.entries(full.jobs)) if (name !== "prepare") expect(job.permissions, name).toBeUndefined();
    expect(full.jobs.prepare.steps.find((step) => step.run)?.run).toBe("node scripts/ci-pipeline.mjs resolve");
    expect(workflow("pipeline-sync").jobs.sync.permissions).toEqual({ contents: "write" });
    expect(workflow("nightly-bugs").on.workflow_run.workflows).toContain("pipeline-sync");
  });
  it("only lets the dedicated patch/minor path merge Dependabot PRs (BUG-0514)", () => {
    const steps = workflow("dependabot-automerge").jobs.automerge.steps;
    const merge = steps.find((step) => step.run?.includes("gh pr merge"));
    expect(merge.if).toBe("steps.metadata.outputs.update-type == 'version-update:semver-patch' || steps.metadata.outputs.update-type == 'version-update:semver-minor'");
    const gate = workflow("automerge").jobs.gate;
    expect(gate.if).toContain("github.event.pull_request.user.login != 'dependabot[bot]'");
    const lookup = gate.steps.find((step) => step.id === "pr").run;
    expect(lookup).toContain("author=$(gh api");
    expect(lookup).toContain(`[ "$author" != 'dependabot[bot]' ]`);
  });

  it("merges through the automerge gate with write access to issues (BUG-0434)", () => {
    // GitHub closes a linked issue as the account that merges. The gate merges with GITHUB_TOKEN;
    // without `issues: write` the closing silently does not happen — seen five times (#1322, #1344,
    // #1533, #1551, #1570), while every merge by a user account closed the issue within two seconds.
    expect(workflow("automerge").permissions["issues"]).toBe("write");
  });
  it("runs the close step on green runs from trusted main code within the serialized group", () => {
    const bugs = workflow("nightly-bugs");
    expect(bugs.concurrency.group).toBe("nightly-bugs");
    expect(bugs.jobs.close.steps.find((step) => step.run)?.run).toBe("node scripts/ci-pipeline.mjs close");
    expect(bugs.jobs.close.steps.find((step) => step.uses?.startsWith("actions/checkout"))?.with?.ref).toBe("main");
    expect(bugs.jobs.close.if).toContain("success");
    expect(bugs.jobs.report.if).toContain("failure");
  });
  it("lädt die Berichtsartefakte des roten Laufs vor dem Ticket — als Daten, ein Fehlschlag hält das Ticket nicht auf", () => {
    const report = workflow("nightly-bugs").jobs.report;
    const steps = report.steps;
    const download = steps.filter((step) => step.uses?.startsWith("actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333"));
    expect(download).toHaveLength(2);
    expect(download.map((step) => step.with)).toMatchObject([
      { pattern: "e2e-report-shard-*", path: "${{ env.CI_REPORT_DIR }}" },
      { name: "vitest-junit", path: "${{ env.CI_REPORT_DIR }}/vitest-junit" },
    ]);
    const runStep = steps.find((step) => step.run)?.run;
    expect(runStep).toBe("node scripts/ci-pipeline.mjs report");
    for (const step of download) {
      expect(step.with).toMatchObject({ "github-token": "${{ github.token }}", "run-id": "${{ github.event.workflow_run.id || inputs.run_id }}" });
      expect(step["continue-on-error"]).toBe(true);
      expect(steps.indexOf(step)).toBeLessThan(steps.indexOf(steps.find((s) => s.run === runStep)));
    }
    expect(report["timeout-minutes"]).toBeGreaterThanOrEqual(10);
    expect(download.every((step) => typeof step["timeout-minutes"] === "number" && step["timeout-minutes"] < report["timeout-minutes"])).toBe(true);
  });
  it("gives vitest-full the full history: the P84 corpus test reads historical commits (BUG-0296)", () => {
    const checkout = workflow("nightly").jobs["vitest-full"].steps.find((step) => step.uses?.startsWith("actions/checkout"));
    expect(checkout.with["fetch-depth"]).toBe(0);
  });
});
