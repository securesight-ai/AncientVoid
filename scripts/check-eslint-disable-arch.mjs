#!/usr/bin/env node
/**
 * EPIC-P101 T101.6 — rejects eslint-disable for Grenzregeln.
 * Scans source for disable directives that mention boundaries/* rules,
 * no-restricted-imports (in feature/composition/app trees), or P101 rule names.
 *
 * Aufruf: node scripts/check-eslint-disable-arch.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  P101_ARCH_PATH_RULE_IDS,
  P101_BOUNDARY_RULE_NAMES,
  P101_ESLINT_RULE_IDS,
} from "../eslint.arch-rules.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

const SKIP_DIR = new Set([
  "node_modules",
  "dist",
  "dist-e2e",
  "data",
  ".git",
  ".cache",
  "playwright-report",
  "test-results",
  "coverage",
]);

const SOURCE_RE = /\.(?:[cm]?[jt]sx?|mjs|cjs)$/;

const RULE_ID_RE = new RegExp(
  `\\b(?:${P101_ESLINT_RULE_IDS.map(escapeRe).join("|")})\\b`,
);

const ARCH_PATH_RULE_ID_RE = new RegExp(
  `\\b(?:${P101_ARCH_PATH_RULE_IDS.map(escapeRe).join("|")})\\b`,
);

const RULE_NAME_RE = new RegExp(
  `\\b(?:${P101_BOUNDARY_RULE_NAMES.map(escapeRe).join("|")})\\b`,
);

/** Paths where disabling no-restricted-imports / bare disable is a Grenzregeln-Bypass. */
const ARCH_PATH_RE =
  /(?:^|[/\\])(?:apps[/\\](?:hub|pwa)[/\\]src[/\\](?:features|composition|app)[/\\]|test[/\\]fixtures[/\\]arch[/\\])/;

/**
 * @param {string} s
 * @returns {string}
 */
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Collect eslint-disable directive argument texts from a line (linear scan).
 * Ignores occurrences inside quotes; avoids catastrophic regex backtracking.
 * @param {string} line
 * @returns {string[]}
 */
export function eslintDisableArgsInLine(line) {
  /** @type {string[]} */
  const args = [];
  let i = 0;
  let quote = /** @type {string | null} */ (null);
  while (i < line.length) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "/" && line[i + 1] === "/") {
      const rest = line.slice(i + 2).trim();
      const m = /^(?:eslint-disable(?:-next-line|-line)?)(?:\s+(.*))?$/.exec(rest);
      if (m) args.push((m[1] ?? "").trim());
      break;
    }
    if (ch === "/" && line[i + 1] === "*") {
      const close = line.indexOf("*/", i + 2);
      const body = (close === -1 ? line.slice(i + 2) : line.slice(i + 2, close)).trim();
      const m = /^eslint-disable(?:-next-line|-line)?(?:\s+([^]*))?/.exec(body);
      if (m) args.push((m[1] ?? "").replace(/\*\/$/, "").trim());
      i = close === -1 ? line.length : close + 2;
      continue;
    }
    i += 1;
  }
  return args;
}

/**
 * @param {string} root
 * @returns {string[]}
 */
export function listSourceFiles(root = REPO) {
  /** @type {string[]} */
  const out = [];
  /**
   * @param {string} dir
   */
  function walk(dir) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith(".") && ent.name !== ".githooks") continue;
      if (SKIP_DIR.has(ent.name)) continue;
      if (ent.isSymbolicLink()) continue;
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
        continue;
      }
      if (!ent.isFile()) continue;
      if (!SOURCE_RE.test(ent.name)) continue;
      out.push(full);
    }
  }
  walk(root);
  return out;
}

/**
 * @param {string} text
 * @param {string} relPath
 * @returns {{ line: number, snippet: string }[]}
 */
export function findForbiddenDisables(text, relPath) {
  /** @type {{ line: number, snippet: string }[]} */
  const hits = [];
  const lines = text.split(/\r?\n/);
  const inArchPath = ARCH_PATH_RE.test(relPath);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const args of eslintDisableArgsInLine(line)) {
      const mentionsRuleId = RULE_ID_RE.test(args);
      const mentionsRuleName = RULE_NAME_RE.test(args);
      const bareDisable = args.length === 0;
      const mentionsArchPathRule = inArchPath && ARCH_PATH_RULE_ID_RE.test(args);
      if (
        mentionsRuleId ||
        mentionsRuleName ||
        mentionsArchPathRule ||
        (bareDisable && inArchPath)
      ) {
        hits.push({ line: i + 1, snippet: line.trim().slice(0, 200) });
      }
    }
  }
  return hits;
}

/**
 * @param {{ root?: string }} [opts]
 * @returns {{ ok: boolean, violations: { file: string, line: number, snippet: string }[], detail: string }}
 */
export function checkEslintDisableArch(opts = {}) {
  const root = opts.root ?? REPO;
  const files = listSourceFiles(root);
  /** @type {{ file: string, line: number, snippet: string }[]} */
  const violations = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const rel = relative(root, file).split(sep).join("/");
    for (const hit of findForbiddenDisables(text, rel)) {
      violations.push({ file: rel, ...hit });
    }
  }
  const ok = violations.length === 0;
  const detail = ok
    ? `0 verbotene eslint-disable (${files.length} Dateien)`
    : `${violations.length} verbotene eslint-disable — z. B. ${violations[0].file}:${violations[0].line}`;
  return { ok, violations, detail };
}

function main() {
  const result = checkEslintDisableArch();
  console.log(`check:eslint-disable-arch: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
  if (!result.ok) {
    for (const v of result.violations.slice(0, 20)) {
      console.error(`  ${v.file}:${v.line}: ${v.snippet}`);
    }
    if (result.violations.length > 20) {
      console.error(`  … und ${result.violations.length - 20} weitere`);
    }
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
