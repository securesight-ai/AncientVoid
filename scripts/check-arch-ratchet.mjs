#!/usr/bin/env node
/**
 * EPIC-P101 T101.4 / P112 T112.2 — Sperrklinke für depcruise-Baseline und
 * eslint-suppressions: Menge der Einträge darf schrumpfen, nie wachsen.
 * Depcruise: Schlüssel (from, to, rule). Suppressions: je Datei+Regel der count.
 *
 * Aufruf: node scripts/check-arch-ratchet.mjs [--ref origin/main] [--json]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE_REL = ".dependency-cruiser-known-violations.json";
const SUPPRESSIONS_REL = "eslint-suppressions.json";
const DEFAULT_REF = "origin/main";

function parseViolations(raw) {
  if (raw == null || raw === "") return [];
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.violations)) return parsed.violations;
  throw new Error("Baseline muss ein Array oder { violations: [...] } sein");
}

export function countKnownViolations(raw) {
  return parseViolations(raw).length;
}

/** Stabiler Schlüssel eines Verstoßes (T112.2). */
export function violationKey(v) {
  const from = v?.from ?? v?.module ?? "";
  const to = v?.to ?? "";
  const rule = typeof v?.rule === "string" ? v.rule : (v?.rule?.name ?? "");
  return `${from}\0${to}\0${rule}`;
}

export function violationKeys(raw) {
  return new Set(parseViolations(raw).map(violationKey));
}

export function readBaselineFile(path) {
  if (!existsSync(path)) throw new Error(`Baseline fehlt: ${path}`);
  return readFileSync(path, "utf8");
}

export function readTextAtRef(ref, rel, { root = REPO, execFile = execFileSync } = {}) {
  try {
    return execFile("git", ["show", `${ref}:${rel}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const msg = String(err?.stderr ?? err?.message ?? err);
    if (/does not exist|exists on disk, but not in|Path .* does not exist|fatal: path/i.test(msg) || err?.status === 128) {
      return null;
    }
    throw err;
  }
}

/** @deprecated Prefer readTextAtRef + violationKeys; kept for ältere Tests. */
export function readBaselineAtRef(ref, opts = {}) {
  const raw = readTextAtRef(ref, opts.rel ?? BASELINE_REL, opts);
  return raw == null ? null : countKnownViolations(raw);
}

function ruleFromKey(key) {
  const parts = String(key).split("\0");
  return parts[2] ?? "";
}

/**
 * Neue Einträge gegenüber der Basis sind rot; Schrumpfen und Tausch
 * (alten weg, neuen dazu) sind rot, sobald etwas Neues erscheint.
 * Ausnahme: Einträge einer Regel, die auf der Basis noch gar nicht vorkam
 * (Erst-Baseline einer neuen Grenzregel, z. B. T112.3).
 */
export function compareViolationSets({ currentKeys, baseKeys, ref = DEFAULT_REF } = {}) {
  const current = currentKeys instanceof Set ? currentKeys : new Set(currentKeys ?? []);
  if (baseKeys == null) {
    return {
      ok: true,
      current: current.size,
      base: null,
      added: [],
      ref,
      detail: `kein Baseline auf ${ref} — Erst-Einführung OK (aktuell ${current.size})`,
    };
  }
  const base = baseKeys instanceof Set ? baseKeys : new Set(baseKeys);
  const baseRules = new Set([...base].map(ruleFromKey));
  const added = [...current]
    .filter((k) => !base.has(k))
    .filter((k) => baseRules.has(ruleFromKey(k)))
    .sort();
  if (added.length > 0) {
    const sample = added.slice(0, 3).map((k) => k.replaceAll("\0", " → "));
    return {
      ok: false,
      current: current.size,
      base: base.size,
      added,
      ref,
      detail: `Baseline neue Einträge: ${added.length} (z. B. ${sample.join("; ")})`,
    };
  }
  if (current.size < base.size) {
    return {
      ok: true,
      current: current.size,
      base: base.size,
      added: [],
      ref,
      detail: `Baseline geschrumpft: ${current.size} < ${base.size} auf ${ref}`,
    };
  }
  if (current.size > base.size) {
    return {
      ok: true,
      current: current.size,
      base: base.size,
      added: [],
      ref,
      detail: `Baseline wuchs nur durch neue Regel(n): ${current.size} > ${base.size} auf ${ref}`,
    };
  }
  return {
    ok: true,
    current: current.size,
    base: base.size,
    added: [],
    ref,
    detail: `Baseline unverändert: ${current.size} (== ${ref})`,
  };
}

/** Anzahl-Vergleich (Rückwärtskompatibilität für ältere Aufrufer/Tests). */
export function compareArchBaseline({ current, base, ref = DEFAULT_REF } = {}) {
  if (base == null) {
    return {
      ok: true,
      current,
      base: null,
      ref,
      detail: `kein Baseline auf ${ref} — Erst-Einführung OK (aktuell ${current})`,
    };
  }
  if (current > base) {
    return {
      ok: false,
      current,
      base,
      ref,
      detail: `Baseline wuchs: ${current} > ${base} auf ${ref}`,
    };
  }
  if (current < base) {
    return {
      ok: true,
      current,
      base,
      ref,
      detail: `Baseline geschrumpft: ${current} < ${base} auf ${ref}`,
    };
  }
  return {
    ok: true,
    current,
    base,
    ref,
    detail: `Baseline unverändert: ${current} (== ${ref})`,
  };
}

/** Suppressions: Map "path\0rule" → count */
export function parseSuppressions(raw) {
  if (raw == null || raw === "") return new Map();
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  /** @type {Map<string, number>} */
  const map = new Map();
  for (const [path, rules] of Object.entries(parsed ?? {})) {
    for (const [rule, meta] of Object.entries(rules ?? {})) {
      const count = typeof meta?.count === "number" ? meta.count : 1;
      map.set(`${path}\0${rule}`, count);
    }
  }
  return map;
}

/**
 * T112.2: je Datei+Regel darf der count nicht steigen.
 * Neue (Datei, Regel)-Paare sind für Startbaselines neuer Regeln erlaubt
 * (T112.4); Tausch unter gleichem Schlüssel wächst den count → rot.
 */
export function compareSuppressions({ current, base, ref = DEFAULT_REF } = {}) {
  if (base == null) {
    return {
      ok: true,
      added: [],
      grown: [],
      ref,
      detail: `keine Suppressions auf ${ref} — Erst-Einführung OK (${current.size} Einträge)`,
    };
  }
  /** @type {string[]} */
  const added = [];
  /** @type {string[]} */
  const grown = [];
  for (const [key, count] of current) {
    if (!base.has(key)) added.push(key);
    else if (count > base.get(key)) grown.push(`${key.replace("\0", " / ")}: ${base.get(key)} → ${count}`);
  }
  if (grown.length) {
    return {
      ok: false,
      added,
      grown,
      ref,
      detail: `Suppressions count gestiegen: ${grown.length} (z. B. ${grown.slice(0, 3).join("; ")})`,
    };
  }
  return {
    ok: true,
    added,
    grown: [],
    ref,
    detail:
      added.length > 0
        ? `Suppressions OK (≤ ${ref}; ${added.length} neue Datei/Regel-Paare für Startbaseline)`
        : `Suppressions OK (≤ ${ref}, ${current.size} Einträge)`,
  };
}

export function checkArchRatchet({
  root = REPO,
  rel = BASELINE_REL,
  suppressionsRel = SUPPRESSIONS_REL,
  ref = DEFAULT_REF,
  execFile = execFileSync,
} = {}) {
  const currentRaw = readBaselineFile(join(root, rel));
  const baseRaw = readTextAtRef(ref, rel, { root, execFile });
  const violations = compareViolationSets({
    currentKeys: violationKeys(currentRaw),
    baseKeys: baseRaw == null ? null : violationKeys(baseRaw),
    ref,
  });

  const suppPath = join(root, suppressionsRel);
  const suppCurrent = existsSync(suppPath) ? parseSuppressions(readFileSync(suppPath, "utf8")) : new Map();
  const suppBaseRaw = readTextAtRef(ref, suppressionsRel, { root, execFile });
  const suppressions = compareSuppressions({
    current: suppCurrent,
    base: suppBaseRaw == null ? null : parseSuppressions(suppBaseRaw),
    ref,
  });

  const ok = violations.ok && suppressions.ok;
  const detail = [violations.detail, suppressions.detail].join(" | ");
  return {
    ok,
    current: violations.current,
    base: violations.base,
    ref,
    detail,
    violations,
    suppressions,
  };
}

function parseArgs(argv) {
  let ref = DEFAULT_REF;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--ref" && argv[i + 1]) ref = argv[++i];
    else if (argv[i] === "--json") json = true;
  }
  return { ref, json };
}

function main() {
  const { ref, json } = parseArgs(process.argv.slice(2));
  const result = checkArchRatchet({ ref });
  if (json) console.log(JSON.stringify(result));
  else console.log(`check:arch-ratchet: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
