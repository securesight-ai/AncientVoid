#!/usr/bin/env node
/**
 * P105 (Dark-Lauf) A9 — Strukturcheck je Umzugsaufgabe.
 *
 * Eine Aufgabe „Feature X umziehen“ ist erst erledigt, wenn
 *  1. `apps/<seite>/src/features/X/` die vier Schichten domain, application, infrastructure und
 *     presentation mit je mindestens einer Datei hat (Schichtordner anderswo zählen nicht) und
 *  2. (Hub) `packages/core/src/modules/X` keine Datei mehr enthält.
 * Lehre aus T101.20/T101.27: „verschoben“ ist nicht „umgebaut“.
 *
 * Aufruf: node scripts/check-feature-moved.mjs [--side hub|pwa] [feature …]
 * Ohne Feature: alle Hub-Features und core-Module. Exit 1, solange eines nicht umgezogen ist.
 * Bewusst kein `check:*` im npm-Skript-Block: Der Check ist ein Kriterium je Umzugsaufgabe,
 * kein Gate für alles andere (heute sind fast alle Features nicht umgezogen).
 */
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const LAYERS = ["domain", "application", "infrastructure", "presentation"];

const hasFiles = (dir) => {
  if (!existsSync(dir)) return false;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isFile() || hasFiles(p)) return true;
  }
  return false;
};

export function listFeatures(repo, side) {
  const names = new Set();
  const add = (dir) => existsSync(dir) && readdirSync(dir).forEach((n) => statSync(join(dir, n)).isDirectory() && names.add(n));
  add(join(repo, "apps", side, "src", "features"));
  if (side === "hub") add(join(repo, "packages", "core", "src", "modules"));
  return [...names].sort();
}

/** Offene Punkte eines Features; leer = umgezogen. */
export function featureMovedProblems(repo, side, feature) {
  const problems = [];
  for (const layer of LAYERS) {
    if (!hasFiles(join(repo, "apps", side, "src", "features", feature, layer))) problems.push(`${feature}: Schicht ${layer} fehlt unter apps/${side}/src/features/${feature}/`);
  }
  if (side === "hub" && hasFiles(join(repo, "packages", "core", "src", "modules", feature))) problems.push(`${feature}: packages/core/src/modules/${feature} enthält noch Dateien`);
  return problems;
}

function main() {
  const args = process.argv.slice(2);
  const sideAt = args.indexOf("--side");
  const side = sideAt >= 0 ? args.splice(sideAt, 2)[1] : "hub";
  if (side !== "hub" && side !== "pwa") {
    console.error("check-feature-moved: --side hub|pwa");
    process.exit(2);
  }
  const features = args.length > 0 ? args : listFeatures(REPO, side);
  const problems = features.flatMap((f) => featureMovedProblems(REPO, side, f));
  const open = new Set(problems.map((p) => p.split(":")[0]));
  if (problems.length === 0) {
    console.log(`check-feature-moved: ${features.length} Feature(s) umgezogen (${side})`);
    return;
  }
  console.error(`check-feature-moved: ${open.size} von ${features.length} Feature(s) nicht umgezogen (${side})`);
  for (const p of problems.slice(0, 60)) console.error(`  ${p}`);
  if (problems.length > 60) console.error(`  … und ${problems.length - 60} weitere`);
  process.exit(1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
