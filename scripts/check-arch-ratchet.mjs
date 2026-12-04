#!/usr/bin/env node
/**
 * EPIC-P101 T101.4 — Sperrklinke für die depcruise-Baseline.
 * Vergleicht die Anzahl bekannter Verstöße in
 * `.dependency-cruiser-known-violations.json` mit derselben Datei auf
 * `origin/main` (oder einem anderen Ref). Darf sinken, nie steigen.
 * Fehlt die Datei auf dem Vergleichs-Ref (Erst-Einführung), ist das OK.
 *
 * Aufruf: node scripts/check-arch-ratchet.mjs [--ref origin/main] [--json]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE_REL = ".dependency-cruiser-known-violations.json";
const DEFAULT_REF = "origin/main";

export function countKnownViolations(raw) {
  if (raw == null || raw === "") return 0;
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (Array.isArray(parsed)) return parsed.length;
  if (parsed && Array.isArray(parsed.violations)) return parsed.violations.length;
  throw new Error("Baseline muss ein Array oder { violations: [...] } sein");
}

export function readBaselineFile(path) {
  if (!existsSync(path)) {
    throw new Error(`Baseline fehlt: ${path}`);
  }
  return countKnownViolations(readFileSync(path, "utf8"));
}

/** Liest die Baseline aus einem Git-Ref; null wenn die Datei dort fehlt. */
export function readBaselineAtRef(ref, { root = REPO, rel = BASELINE_REL, execFile = execFileSync } = {}) {
  try {
    const raw = execFile("git", ["show", `${ref}:${rel}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return countKnownViolations(raw);
  } catch (err) {
    const msg = String(err?.stderr ?? err?.message ?? err);
    if (/does not exist|exists on disk, but not in|Path .* does not exist|fatal: path/i.test(msg) || err?.status === 128) {
      return null;
    }
    throw err;
  }
}

/**
 * @returns {{ ok: boolean, current: number, base: number | null, ref: string, detail: string }}
 */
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

export function checkArchRatchet({
  root = REPO,
  rel = BASELINE_REL,
  ref = DEFAULT_REF,
  execFile = execFileSync,
} = {}) {
  const current = readBaselineFile(join(root, rel));
  const base = readBaselineAtRef(ref, { root, rel, execFile });
  return compareArchBaseline({ current, base, ref });
}

function parseArgs(argv) {
  let ref = DEFAULT_REF;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--ref" && argv[i + 1]) {
      ref = argv[++i];
    } else if (argv[i] === "--json") {
      json = true;
    }
  }
  return { ref, json };
}

function main() {
  const { ref, json } = parseArgs(process.argv.slice(2));
  const result = checkArchRatchet({ ref });
  if (json) {
    console.log(JSON.stringify(result));
  } else {
    console.log(`check:arch-ratchet: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
