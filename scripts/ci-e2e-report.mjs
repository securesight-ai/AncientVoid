#!/usr/bin/env node
/**
 * E2E-Skip-/Fehlerbericht für die CI (EPIC-P28 T28.4): liest die Playwright-
 * JUnit-Datei und schreibt ci-artifacts/e2e-report.md mit SHA, Runner,
 * Zählern und benannten Skips. Skips sind keine Pässe — fehlende JUnit-Datei,
 * null Tests oder Failures machen den Bericht rot, damit „versehentlich
 * fehlende Tests“ (z. B. Browser nicht installiert) nie grün aussehen.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = resolve(import.meta.dirname, "..");

const cut = (text, max = 300) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function parseJUnit(xml) {
  // Playwright schreibt je <testsuite> pro Spec-Datei — über alle summieren,
  // nicht nur die erste lesen (Lauf 3034262577 zeigte sonst „3 Tests“).
  const suites = [...xml.matchAll(/<testsuite\b[^>]*>/g)].map((m) => m[0]);
  const sum = (name) =>
    suites.reduce((acc, suite) => acc + (Number(suite.match(new RegExp(`\\b${name}="(-?\\d+)"`))?.[1] ?? 0)), 0);
  // An <testcase> splitten: jedes Segment trägt seine Attribute bis zum
  // ersten ">" und danach den Rumpf — selbstschließende Tags bleiben eigenständig.
  const segments = xml.split(/<testcase\b/).slice(1);
  // Projekt je Testcase: Playwright schreibt es als hostname der <testsuite>
  // (Projekt mobile/desktop), vitest den Runner — der Aufrufer entscheidet, ob es gilt.
  const projects = [];
  let project = "";
  for (const m of xml.matchAll(/<testsuite\b[^>]*>|<testcase\b/g)) {
    if (m[0].startsWith("<testsuite")) project = m[0].match(/\bhostname="([^"]*)"/)?.[1] ?? "";
    else projects.push(project);
  }
  // Benannte und numerische Entities (&#60;, &#x3C;) — vitest schreibt beide in message-Attributen.
  const decode = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|#39);/gi, (m, e) => {
    if (!e.startsWith("#")) return { lt: "<", gt: ">", amp: "&", quot: '"', "#39": "'" }[e.toLowerCase()];
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
  const skipped = [];
  const cases = [];
  for (const [index, seg] of segments.entries()) {
    const gt = seg.indexOf(">");
    const attrs = seg.slice(0, gt);
    const body = seg.slice(gt + 1);
    const inner = body.split("</testcase>")[0];
    const name = attrs.match(/\bname="([^"]*)"/)?.[1] ?? "?";
    const cls = attrs.match(/\bclassname="([^"]*)"/)?.[1] ?? "";
    if (/<skipped\b/.test(body)) skipped.push(`${cls} › ${name}`.trim());
    // Status aus dem Elementnamen: Playwright schreibt mit includeRetries fehlgeschlagene
    // Vorversuche als <flakyFailure>/<rerunFailure>, nicht als <failure> — die Zähler bleiben unverändert.
    const status = /<(flakyFailure|flakyError)\b/.test(inner)
      ? "flaky"
      : /<failure\b/.test(inner) ? "failed" : /<error\b/.test(inner) ? "error" : /<skipped\b/.test(inner) ? "skipped" : "passed";
    // Datei und Zeile trägt Playwright nur im Fehlertext („[mobile] › x.spec.ts:80:3 › …“).
    const location = inner.match(/› \S+?:(\d+:\d+) › /)?.[1];
    // Meldung aus dem Fehlerelement: message-Attribut, sonst Elementtext (ohne Kindelemente wie den Stack).
    // Letztes Element gewinnt: bei includeRetries steht der Endstand nach dem Vorversuch (<rerunFailure>).
    const fault = [...inner.matchAll(/<(?:failure|error|flakyFailure|flakyError|rerunFailure|rerunError)\b([^>]*)(?:\/>|>([\s\S]*?)<\/(?:failure|error|flakyFailure|flakyError|rerunFailure|rerunError)>)/g)].at(-1);
    const raw = fault?.[1].match(/\bmessage="([^"]*)"/)?.[1] ?? fault?.[2].replace(/<[^>]*>/g, " ") ?? "";
    cases.push({
      file: attrs.match(/\bfile="([^"]*)"/)?.[1] ?? cls,
      name: decode(name),
      line: location,
      project: projects[index],
      status,
      // Bestandene und übersprungene Tests tragen "" — die Form bleibt für die Verbraucher stabil.
      message: status === "passed" || status === "skipped" ? "" : cut(decode(raw).replace(/\s+/g, " ").trim()),
    });
  }
  // Selbst zählen, falls der Reporter Summary-Attribute nicht setzt.
  return {
    tests: sum("tests") || segments.length,
    failures: Math.max(sum("failures"), [...xml.matchAll(/<failure\b/g)].length),
    errors: Math.max(sum("errors"), [...xml.matchAll(/<error\b/g)].length),
    skipped,
    cases,
  };
}

export function buildReport(data, meta) {
  const lines = [
    "# E2E-Bericht (CI)",
    "",
    `- Commit: \`${meta.sha}\``,
    `- Runner: ${meta.runner}`,
    `- Pipeline/Job: ${meta.pipeline}`,
    `- Image: ${meta.image}, Node: ${meta.node}, Playwright: ${meta.playwright}`,
    `- Laufzeit-Artefakte: \`playwright-report/\`, \`test-results/\` (14 Tage)`,
    "",
    `**${data.tests} Tests · ${data.failures} Failures · ${data.errors} Errors · ${data.skipped.length} Skips**`,
    "",
  ];
  if (data.skipped.length > 0) {
    lines.push("## Skips (keine Pässe)", "");
    for (const s of data.skipped) lines.push(`- ${s}`);
    lines.push("");
  }
  lines.push(data.failures + data.errors === 0 && data.tests > 0 ? "**Grün** — alle gelaufenen Tests bestanden." : "**Rot** — siehe Failures/Errors oben.");
  return lines.join("\n") + "\n";
}

export function main(paths = {}) {
  const junitPath = paths.junitPath ?? join(repoRoot, "test-results", "e2e-junit.xml");
  const reportPath = paths.reportPath ?? join(repoRoot, "ci-artifacts", "e2e-report.md");
  let xml;
  try {
    xml = readFileSync(junitPath, "utf-8");
  } catch {
    console.error(`FAIL: ${junitPath} fehlt — der E2E-Lauf hat keinen Bericht erzeugt (Browser/Tests fehlten?).`);
    process.exitCode = 1;
    return;
  }
  const data = parseJUnit(xml);
  if (data.tests === 0) {
    console.error("FAIL: JUnit enthält 0 Tests — E2E lief nicht vollständig.");
    process.exitCode = 1;
    return;
  }
  // GitHub Actions (GITHUB_*); CI_COMMIT_SHA bleibt als Override (Tests, Altläufe).
  const env = process.env;
  const runUrl = env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null;
  const sha = env.CI_COMMIT_SHA ?? env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).trim();
  const meta = {
    sha,
    runner: env.RUNNER_NAME ? `${env.RUNNER_NAME} (${env.RUNNER_OS ?? "?"}/${env.RUNNER_ARCH ?? "?"})` : "lokal",
    pipeline: runUrl ? `[${env.GITHUB_RUN_ID}](${runUrl})` : "lokaler Lauf",
    image: env.ImageOS ? `GitHub-hosted ${env.ImageOS}` : "lokal",
    node: process.version,
    playwright: JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf-8")).devDependencies["playwright"] ?? "?",
  };
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, buildReport(data, meta));
  console.log(`E2E-Bericht: ${data.tests} Tests, ${data.skipped.length} Skips → ${reportPath}`);
  if (data.failures > 0 || data.errors > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
