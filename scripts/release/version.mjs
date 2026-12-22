#!/usr/bin/env node
// EPIC-P116 T116.1 — nächste Version aus Git: Basis-Tag + Commit-Notation der First-Parent-Commits + Wächter-Dateien.
// Reine Funktion `next()`; kein Raten: ein Commit ohne Notation bricht ab und wird genannt (AC-P116-9).
//
//   node scripts/release/version.mjs --dry-run [--base vX.Y.Z] [--json]
//
// Regeln (Epic §3.2): F hebt Minor, B hebt Patch; r d t e a m heben nichts.
// Eine geänderte Wächter-Datei hebt Major (auch vor 1.0: 0.x → 1.0.0; Auslegung des Epic-Satzes „0.x wird (x+1).0.0“,
// siehe test „Wächter vor 1.0“ — bei Abweichung hier und im Test ändern).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** docs/commit-notation.md; dieselbe Form wie apps/hub/.../notation.ts (Gleichheit prüft ein Test). */
const NOTATION_RE = /^([.@^!]) ([FBrdteam]) ([a-z0-9][a-z0-9/._-]*): (.+)$/;
const PR_NUMBER_RE = /\s\(#(\d+)\)$/;
const LEVEL = { F: "minor", B: "patch" };
const RANK = { none: 0, patch: 1, minor: 2, major: 3 };

/** AncientVoid: Dateien, deren Änderung den Major hebt (Epic §3.2). */
export const GUARDS = [/^apps\/hub\/test\/fixtures\/route-inventory\.txt$/, /^db-schema\.sql$/, /^apps\/hub\/test\/fixtures\/db-schema\.sql$/, /^packages\/contracts\/src\//];

export function parseSubject(subject) {
  const pr = PR_NUMBER_RE.exec(subject);
  const rest = pr ? subject.slice(0, pr.index) : subject;
  const m = NOTATION_RE.exec(rest);
  return m ? { risk: m[1], intent: m[2], area: m[3], summary: m[4], prNumber: pr ? Number(pr[1]) : null } : null;
}

export function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text).trim());
  if (!m) throw new Error(`Keine Version X.Y.Z: „${text}“`);
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

/** `commits`: [{ sha, subject }] seit der Basis, `guardFiles`: geänderte Wächter-Dateien. */
/** `guards`: [{ file, deleted }] — geänderte Wächter-Dateien mit der Zahl entfernter Zeilen. */
export function next({ base, commits, guards = [] }) {
  const v = parseVersion(base);
  let level = "none";
  const causes = [];
  for (const c of commits) {
    const n = parseSubject(c.subject);
    if (!n) throw new Error(`Commit ${c.sha.slice(0, 9)} ohne Notation — keine Stufe geraten: „${c.subject}“ (docs/commit-notation.md)`);
    if (n.risk === "@") throw new Error(`Commit ${c.sha.slice(0, 9)} ist „@“ (Zwischenstand) auf dem Hauptstrang: „${c.subject}“`);
    const l = LEVEL[n.intent];
    if (l) { causes.push({ sha: c.sha, subject: c.subject, level: l }); if (RANK[l] > RANK[level]) level = l; }
  }
  for (const g of guards) {
    const l = g.deleted > 0 ? "major" : "minor";
    causes.push({ sha: null, subject: g.deleted > 0 ? `Wächter-Datei verliert ${g.deleted} Zeile(n): ${g.file}` : `Wächter-Datei additiv erweitert: ${g.file}`, level: l });
    if (RANK[l] > RANK[level]) level = l;
  }
  const out = level === "major" ? { major: v.major + 1, minor: 0, patch: 0 } : level === "minor" ? { ...v, minor: v.minor + 1, patch: 0 } : level === "patch" ? { ...v, patch: v.patch + 1 } : v;
  return { version: `${out.major}.${out.minor}.${out.patch}`, level, causes };
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Höchster `v*`-Tag; er muss auf main (HEAD) liegen (AC-P116-11). */
export function baseTag(explicit) {
  const tags = (explicit ? [explicit] : git("tag", "--list", "v[0-9]*").split("\n").filter(Boolean))
    .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
    .sort((a, b) => { const x = parseVersion(a), y = parseVersion(b); return x.major - y.major || x.minor - y.minor || x.patch - y.patch; });
  const tag = tags.at(-1);
  if (!tag) throw new Error("Kein Basis-Tag vX.Y.Z — den ersten Tag setzt der Mensch auf dem freigegebenen Stand (EPIC-P116 T116.3).");
  try { git("merge-base", "--is-ancestor", tag, "HEAD"); } catch { throw new Error(`Tag ${tag} liegt nicht auf HEAD/main — kein Basisstand (AC-P116-11).`); }
  return tag;
}

/** Geänderte Wächter-Dateien zwischen zwei Ständen mit der Zahl entfernter Zeilen (für next() und die Verträglichkeitsprüfung). */
export function guardChanges(from, to = "HEAD") {
  return git("diff", "--numstat", `${from}..${to}`).split("\n").filter(Boolean)
    .map((l) => { const [, deleted, ...name] = l.split("\t"); return { file: name.join("\t"), deleted: deleted === "-" ? 1 : Number(deleted) }; })
    .filter((g) => GUARDS.some((re) => re.test(g.file)));
}

/**
 * Korrekturliste für Merge-Commits, deren Titel die Notation verfehlt haben (ein gemergter Commit lässt sich nicht
 * ändern, `next()` rät keine Stufe). Datei `scripts/release/notation-overrides.json`: { "<sha>": { "subject": "^ r pwa: …", "reason": "…" } }.
 * Nur ein voller 40-stelliger SHA gilt; jeder Eintrag trägt eine Begründung und eine gültige Notation.
 */
export function applyOverrides(commits, overrides) {
  return commits.map((c) => {
    const o = overrides?.[c.sha];
    if (!o) return c;
    if (typeof o.subject !== "string" || typeof o.reason !== "string" || !o.reason.trim() || !parseSubject(o.subject)) throw new Error(`Korrektur für ${c.sha.slice(0, 9)} ungültig (Notation und Begründung nötig)`);
    return { ...c, subject: o.subject };
  });
}

/**
 * Ausnahmen für Wächter-Zeilen, die der Eigentümer als rein additiv freigegeben hat (21.12.2026): eine geänderte Zeile zählt sonst als
 * verlorene und höbe Major. Datei `scripts/release/guard-waivers.json`: { "<Basis-Tag>": { "<Datei>": { "deleted": N, "reason": "…" } } }.
 * Gilt nur für genau diesen Basis-Tag und höchstens N Zeilen; jede weitere verlorene Zeile zählt wieder (Major). Ohne Begründung ungültig.
 */
export function applyGuardWaivers(guards, waivers, base) {
  const forBase = waivers?.[base];
  if (!forBase) return guards;
  return guards.map((g) => {
    const w = forBase[g.file];
    if (!w) return g;
    if (!Number.isInteger(w.deleted) || w.deleted < 1 || typeof w.reason !== "string" || !w.reason.trim()) throw new Error(`Ausnahme für ${g.file} ungültig (deleted ≥ 1 und Begründung nötig)`);
    return { ...g, deleted: Math.max(0, g.deleted - w.deleted) };
  });
}

export function readRange(base) {
  let overrides = {};
  try { overrides = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "notation-overrides.json"), "utf8")); } catch { /* keine Datei: keine Korrekturen */ }
  let waivers = {};
  try { waivers = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "guard-waivers.json"), "utf8")); } catch { /* keine Datei: keine Ausnahmen */ }
  const commits = applyOverrides(git("log", "--first-parent", "--format=%H%x1f%s", `${base}..HEAD`).split("\n").filter(Boolean).map((l) => { const [sha, subject] = l.split("\x1f"); return { sha, subject }; }), overrides);
  return { commits, guards: applyGuardWaivers(guardChanges(base), waivers, base) };
}

function main() {
  const args = process.argv.slice(2);
  const base = baseTag(args.includes("--base") ? args[args.indexOf("--base") + 1] : undefined);
  const result = next({ base, ...readRange(base) });
  if (args.includes("--json")) console.log(JSON.stringify({ base, ...result }, null, 2));
  else {
    console.log(`Basis ${base} → nächste Version ${result.version} (${result.level})`);
    for (const c of result.causes) console.log(`  ${c.level.padEnd(5)} ${c.sha ? c.sha.slice(0, 9) : "—        "} ${c.subject}`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(`release:version: ${e.message}`); process.exit(1); }
}
