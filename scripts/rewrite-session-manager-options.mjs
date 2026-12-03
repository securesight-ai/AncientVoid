#!/usr/bin/env node
/**
 * EPIC-P101 T101.19 — Positionsargumente → SessionManagerOptions.
 * Idempotent: new SessionManager({ ... }) bleibt unverändert.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const REPO = join(fileURLToPath(import.meta.url), "..", "..");

const PARAMS = [
  "db",
  "events",
  "adapters",
  "workers",
  "heartbeatIntervalMs",
  "workplace",
  "approvals",
  "dailyCapUsd",
  "reportingSinks",
  "observability",
  "mirrorDataDir",
  "defaultPermissionMode",
  "mainSyncSettings",
  "pforte",
];

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "coverage", "data", ".scratch"]);

/**
 * @param {string} dir
 * @param {string[]} out
 */
function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(?:[cm]?[jt]sx?)$/.test(name)) out.push(p);
  }
}

/**
 * @param {ts.Node} node
 * @param {ts.SourceFile} sf
 */
function isUndefined(node, sf) {
  return node.kind === ts.SyntaxKind.Identifier && node.getText(sf) === "undefined";
}

/**
 * @param {string} filePath
 * @param {boolean} dryRun
 */
function rewriteFile(filePath, dryRun) {
  const text = readFileSync(filePath, "utf8");
  if (!text.includes("new SessionManager")) return false;
  const sf = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  /** @type {{ start: number, end: number, next: string }[]} */
  const edits = [];

  /**
   * @param {ts.Node} node
   */
  function visit(node) {
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(sf) === "SessionManager" &&
      node.arguments &&
      node.arguments.length > 0
    ) {
      const args = [...node.arguments];
      // Already options object?
      if (args.length === 1 && ts.isObjectLiteralExpression(args[0])) {
        // nothing
      } else {
        /** @type {string[]} */
        const props = [];
        for (let i = 0; i < args.length && i < PARAMS.length; i++) {
          const arg = args[i];
          if (isUndefined(arg, sf)) continue;
          props.push(`${PARAMS[i]}: ${arg.getText(sf)}`);
        }
        if (props.length > 0) {
          // Replace from first arg through last arg (inside parens)
          const start = args[0].getStart(sf);
          const end = args[args.length - 1].getEnd();
          const indent = " ".repeat(Math.max(0, sf.getLineAndCharacterOfPosition(start).character));
          const multiline = props.join(", ").length > 80 || text.slice(start, end).includes("\n");
          const next = multiline
            ? `{\n${props.map((p) => `${indent}  ${p}`).join(",\n")},\n${indent}}`
            : `{ ${props.join(", ")} }`;
          edits.push({ start, end, next });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (edits.length === 0) return false;
  edits.sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of edits) out = out.slice(0, e.start) + e.next + out.slice(e.end);
  if (!dryRun) writeFileSync(filePath, out);
  console.log(`${relative(REPO, filePath)}: ${edits.length}`);
  return true;
}

const dry = process.argv.includes("--dry-run");
const files = [];
walk(REPO, files);
let n = 0;
for (const f of files) {
  if (rewriteFile(f, dry)) n += 1;
}
console.log(`${dry ? "would rewrite" : "rewrote"} ${n} files`);
