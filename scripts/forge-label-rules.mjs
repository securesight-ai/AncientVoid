// Reine Label-Regeln (ohne Imports): von forge-labels.mjs (Sync) und issue-audit.mjs (Klasse h) geteilt.
// Schreibweise: GitHub `severity: S2`, GitLab `severity::S2` (exklusiv). Siehe docs/issues.md §Labels.

export const SEVERITIES = { S1: "Datenverlust/Sicherheit/Totalausfall", S2: "Kernfunktion gestört", S3: "Einschränkung mit Umweg", S4: "Kosmetik" };
export const SEVERITY_COLORS = { S1: "b60205", S2: "d93f0b", S3: "fbca04", S4: "c5def5" };
export const AREAS = ["pwa", "core", "server", "adapters", "e2e", "hub", "workers", "tests", "ops", "ci", "workspace", "scripts", "loops", "hubctl"];
export const TYPES = { epic: "Epic-Phase (EPIC-Pn)", "ci-bug": "Fehler der CI/Nightly-Läufe" };
// Commit-Notation (docs/commit-notation.md): Risiko und Absicht im PR-Titel.
export const RISKS = { ".": "beweisbar sicher", "^": "geprüft", "!": "riskant (nur live/teilweise belegt)" };
export const INTENTS = { F: "feature", B: "bugfix", r: "refactoring", d: "docs", t: "tests", e: "tooling", a: "automatisch" };
export const RISK_NAMES = { ".": "safe", "^": "verified", "!": "risky" };

export const labelName = (forge, group, value) => `${group}${forge === "gitlab" ? "::" : ": "}${value}`;

/** Soll-Labels einer Bug-Akte (unbekannte Werte werden ignoriert). */
export function labelsForBug(frontmatter, forge = "github") {
  const labels = ["bug"];
  const severity = String(frontmatter?.severity ?? "").trim().toUpperCase();
  if (severity in SEVERITIES) labels.push(labelName(forge, "severity", severity));
  for (const area of String(frontmatter?.area ?? "").split(",").map((a) => a.trim())) if (AREAS.includes(area)) labels.push(labelName(forge, "area", area));
  return labels;
}

/** Soll-Labels eines Issues nach Titel: BUG-NNNN → Akte, EPIC-Pn → Epic. `akten`: Map Nummer → Frontmatter. */
export function labelsForIssueTitle(title, akten, forge = "github") {
  const bug = String(title).match(/^BUG-(\d{4})\b/);
  if (bug) { const fm = akten.get(Number(bug[1])); return fm ? labelsForBug(fm, forge) : []; }
  if (/\bEPIC-P\d+/.test(title)) return ["enhancement", labelName(forge, "type", "epic")];
  return [];
}

/** Soll-Labels eines PR nach Titel `<Risiko> <Absicht> <bereich>: …`; sonst leer. */
export function labelsForPrTitle(title) {
  const m = String(title).match(/^([.^!@]) ([FBrdteam]) [^\s:]+:/);
  if (!m) return [];
  const labels = [];
  if (m[1] in RISK_NAMES) labels.push(labelName("github", "risk", RISK_NAMES[m[1]]));
  if (m[2] in INTENTS) labels.push(labelName("github", "intent", INTENTS[m[2]]));
  return labels;
}

/** Soll-Labels aus einem Issue-Formular (.github/ISSUE_TEMPLATE/*.yml): GitHub rendert Dropdowns als
 *  `### Severity` / `### Area` + Wert. Body ist untrusted — nur Whitelist-Werte werden Labels. */
export function labelsForIssueForm(body) {
  const section = (name) => String(body ?? "").replace(/\r\n/g, "\n").match(new RegExp(`^### ${name}\\n\\n([^\\n]+)`, "m"))?.[1].trim();
  const labels = [];
  const severity = section("Severity");
  if (severity && severity in SEVERITIES) labels.push(labelName("github", "severity", severity));
  const area = section("Area");
  if (area && AREAS.includes(area)) labels.push(labelName("github", "area", area));
  return labels;
}
