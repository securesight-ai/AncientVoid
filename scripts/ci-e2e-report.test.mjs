import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildReport, main, parseJUnit } from "./ci-e2e-report.mjs";

const green = `<?xml version="1.0"?>
<testsuite name="e2e" tests="3" failures="0" errors="0" skipped="0">
  <testcase classname="e2e/specs/a.spec.ts" name="läuft"/>
  <testcase classname="e2e/specs/a.spec.ts" name="läuft auch"><system-out>ok</system-out></testcase>
  <testcase classname="e2e/specs/b.spec.ts" name="drittens"/>
</testsuite>`;

const withSkipsAndFailure = `<?xml version="1.0"?>
<testsuite name="e2e" tests="4" failures="1" errors="0" skipped="1">
  <testcase classname="e2e/specs/a.spec.ts" name="ok"/>
  <testcase classname="e2e/specs/m.spec.ts" name="Handoff am Handy"><skipped><![CDATA[nur Desktop]]></skipped></testcase>
  <testcase classname="e2e/specs/c.spec.ts" name="kaputt"><failure message="Timeout">…</failure></testcase>
  <testcase classname="e2e/specs/c.spec.ts" name="ok2"/>
</testsuite>`;

describe("ci-e2e-report (EPIC-P28 T28.4)", () => {
  it("zählt Tests, Failures und benannte Skips korrekt", () => {
    expect(parseJUnit(green)).toEqual({ tests: 3, failures: 0, errors: 0, skipped: [], cases: [
      { file: "e2e/specs/a.spec.ts", name: "läuft", line: undefined, project: "", status: "passed", message: "" },
      { file: "e2e/specs/a.spec.ts", name: "läuft auch", line: undefined, project: "", status: "passed", message: "" },
      { file: "e2e/specs/b.spec.ts", name: "drittens", line: undefined, project: "", status: "passed", message: "" },
    ] });
    const data = parseJUnit(withSkipsAndFailure);
    expect(data.tests).toBe(4);
    expect(data.failures).toBe(1);
    expect(data.skipped).toEqual(["e2e/specs/m.spec.ts › Handoff am Handy"]);
  });

  it("zählt Failures selbst nach, wenn das Summary-Attribut fehlt", () => {
    const noSummary = withSkipsAndFailure.replace('tests="4" failures="1" errors="0" skipped="1"', 'tests="4"');
    expect(parseJUnit(noSummary).failures).toBe(1);
  });

  it("zerlegt die Testcases nach Status, Spec-Datei, Zeile und Projekt (EPIC-P94 T94.3) — gegen die aufgezeichneten Berichte", () => {
    const fixture = (name) => readFileSync(join(import.meta.dirname, "fixtures", "ci-pipeline", name), "utf-8");
    const e2e = parseJUnit(fixture("e2e-junit.xml")).cases;
    expect(e2e.map((c) => [c.file, c.line, c.project, c.status])).toEqual([
      ["breiten.spec.ts", undefined, "mobile", "passed"],
      ["breiten.spec.ts", "80:3", "mobile", "failed"],
      ["android-device.spec.ts", undefined, "mobile", "passed"],
      ["android-device.spec.ts", undefined, "mobile", "skipped"],
    ]);
    expect(e2e[1].name).toContain("› Start, Session und Nyx-Blatt");
    const vitest = parseJUnit(fixture("vitest-junit.xml")).cases;
    expect(vitest).toEqual([
      { file: "apps/companion/test/companion.test.ts", name: "desktop companion against a real hub (T11.2/T11.3/T11.5) > the person sees the focused window, sends text; the companion types it once into exactly that window", line: undefined, project: "runner", status: "passed", message: "" },
      { file: "packages/core/test/logger.test.ts", name: "redactFields > replaces authorization with [redacted]", line: undefined, project: "runner", status: "failed", message: "expected 'Bearer …' to be '[redacted]'" },
    ]);
    expect(parseJUnit('<testsuite name="e.spec.ts"><testcase file="e.spec.ts" classname="e.spec.ts" name="x"><error message="boom"/></testcase></testsuite>').cases).toEqual([{ file: "e.spec.ts", name: "x", line: undefined, project: "", status: "error", message: "boom" }]);
  });

  it("trägt die Fehlermeldung je Testcase (message-Attribut, sonst Elementtext): decodiert, Whitespace zusammengezogen, auf 300 Zeichen gekürzt", () => {
    const data = parseJUnit(`<testsuite name="t" tests="4">
      <testcase name="text" classname="t"><failure>\n  Error:   x &lt;y&gt; &amp;   z\n  zweite Zeile  </failure></testcase>
      <testcase name="lang" classname="t"><flakyError message="${"a".repeat(400)}"/></testcase>
      <testcase name="skip" classname="t"><skipped message="nur Desktop"/></testcase>
      <testcase name="rerun" classname="t"><rerunFailure message="vorversuch &amp;q"/><failure message="Endstand"/></testcase>
    </testsuite>`);
    expect(data.cases.map((c) => [c.name, c.status, c.message])).toEqual([
      ["text", "failed", "Error: x <y> & z zweite Zeile"],
      ["lang", "flaky", `${"a".repeat(299)}…`],
      ["skip", "skipped", ""],
      ["rerun", "failed", "Endstand"],
    ]);
  });

  it("liest flaky und erneuerte Fehlversuche aus den includeRetries-Elementen, ohne die Zähler zu verändern", () => {
    const data = parseJUnit(readFileSync(join(import.meta.dirname, "fixtures", "ci-pipeline", "e2e-junit-retries.xml"), "utf-8"));
    expect(data.cases.map((c) => [c.name, c.status, c.line])).toEqual([
      ["flaky probe", "flaky", undefined],
      ["clean probe", "passed", undefined],
      ["failing probe", "failed", "5:1"],
    ]);
    // flakyFailure/rerunFailure sind kein <failure>: der Vorversuch zählt nicht noch einmal.
    expect(data).toMatchObject({ tests: 3, failures: 1, errors: 0, skipped: [] });
  });

  it("Benennt Null-Tests und macht Skips im Bericht sichtbar", () => {
    expect(parseJUnit('<testsuite name="e2e" tests="0">').tests).toBe(0);
    const md = buildReport({ tests: 4, failures: 1, errors: 0, skipped: ["s › k"] }, { sha: "abc", runner: "r", pipeline: "p", image: "node:26", node: "v26", playwright: "^1.64" });
    expect(md).toContain("4 Tests · 1 Failures · 0 Errors · 1 Skips");
    expect(md).toContain("- s › k");
    expect(md).toContain("**Rot**");
    expect(buildReport({ tests: 3, failures: 0, errors: 0, skipped: [] }, { sha: "abc", runner: "r", pipeline: "p", image: "node:26", node: "v26", playwright: "^1" })).toContain("**Grün**");
  });

  it("summiert über alle testsuites (Playwright: eine je Spec-Datei)", () => {
    const playwright = `<?xml version="1.0"?>
<testsuites name="e2e" tests="5" failures="0" errors="0" skipped="1">
  <testsuite name="e2e/specs/klein.spec.ts" tests="3" failures="0" errors="0" skipped="1" timestamp="2026-11-06">
    <testcase classname="e2e/specs/klein.spec.ts" name="a"/>
    <testcase classname="e2e/specs/klein.spec.ts" name="b"><skipped><![CDATA[Handoff nur Desktop]]></skipped></testcase>
    <testcase classname="e2e/specs/klein.spec.ts" name="c"/>
  </testsuite>
  <testsuite name="e2e/specs/gross.spec.ts" tests="2" failures="0" errors="0" skipped="0">
    <testcase classname="e2e/specs/gross.spec.ts" name="x"/>
    <testcase classname="e2e/specs/gross.spec.ts" name="y"/>
  </testsuite>
</testsuites>`;
    const data = parseJUnit(playwright);
    expect(data.tests).toBe(5);
    expect(data.failures).toBe(0);
    expect(data.skipped).toEqual(["e2e/specs/klein.spec.ts › b"]);
  });

  it("schlägt fehl, wenn die JUnit-Datei fehlt (fail loud)", () => {
    const dir = mkdtempSync(join(tmpdir(), "ancientvoid-ci-report-"));
    const heard = [];
    const errors = console.error;
    console.error = (m) => heard.push(m);
    try {
      main({ junitPath: join(dir, "fehlt.xml"), reportPath: join(dir, "r.md") });
    } finally {
      console.error = errors;
    }
    expect(heard.join("\n")).toContain("fehlt");
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
  });

  it("schreibt den Bericht und bleibt bei grünem Lauf Exit-null", () => {
    const dir = mkdtempSync(join(tmpdir(), "ancientvoid-ci-report-"));
    writeFileSync(join(dir, "e2e-junit.xml"), green);
    const was = process.env.CI_COMMIT_SHA;
    process.env.CI_COMMIT_SHA = "0000000000000000000000000000000000000000";
    try {
      main({ junitPath: join(dir, "e2e-junit.xml"), reportPath: join(dir, "e2e-report.md") });
    } finally {
      if (was === undefined) delete process.env.CI_COMMIT_SHA;
      else process.env.CI_COMMIT_SHA = was;
    }
    expect(readFileSync(join(dir, "e2e-report.md"), "utf-8")).toContain("**Grün**");
    expect(process.exitCode).toBeUndefined();
  });
});
