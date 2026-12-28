#!/usr/bin/env node
/** EPIC-P130: globale Learning-Loop und die projektindividuelle Zugangsdatei anlegen. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const globalSource = join(root, "docs", "learning-loop-global.md");
const templateSource = join(root, "docs", "learning-loop-projekt-vorlage.md");
const globalTarget = join(process.env.ANCIENTVOID_LEARNING_LOOP_DIR ?? join(homedir(), ".agents", "learning-loop"), "global.md");

function usage() {
  console.log("Usage: node scripts/learning-loop-install.mjs [project-directory] [--force]");
  console.log("  copies the cross-project loop to ~/.agents/learning-loop/global.md");
  console.log("  creates docs/learning-loop.md in the project without overwriting an existing file");
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) { usage(); process.exit(0); }
const force = args.includes("--force");
const projectArg = args.find((a) => !a.startsWith("--"));
const project = projectArg ? resolve(projectArg) : root;

if (!existsSync(globalSource) || !existsSync(templateSource)) {
  throw new Error("Learning-Loop-Vorlagen fehlen im AncientVoid-Repository");
}
mkdirSync(dirname(globalTarget), { recursive: true });
if (force || !existsSync(globalTarget)) copyFileSync(globalSource, globalTarget);

const target = join(project, "docs", "learning-loop.md");
if (!existsSync(target) || force) {
  mkdirSync(dirname(target), { recursive: true });
  const name = project.split(/[\\/]/).filter(Boolean).at(-1) ?? "Projekt";
  const text = readFileSync(templateSource, "utf8").replace("<Projektname>", name);
  if (!existsSync(target) || readFileSync(target, "utf8") !== text) writeFileSync(target, text);
}

console.log(`Learning-Loop installiert: ${globalTarget}`);
console.log(`Projekt-Zugang: ${target}`);
