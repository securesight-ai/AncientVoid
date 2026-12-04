#!/usr/bin/env node
/**
 * EPIC-P101 T101.5 — Feature-Zyklen (Tarjan-SCC inkl. Typ-Importe).
 * dependency-cruiser sieht nur Dateizyklen; dieses Skript baut den
 * Modulgraphen auf Feature-/Modul-Ebene (wie die Architekturanalyse).
 *
 * Scopes: PWA-Features, Hub-Features (falls vorhanden), übergangsweise
 * packages/core/src/modules. Sperrklinke: größte SCC wächst nicht
 * (.feature-cycles-baseline.json; Baseline selbst ≤ origin/main).
 *
 * Aufruf: node scripts/check-feature-cycles.mjs [--ref origin/main] [--json]
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE_REL = ".feature-cycles-baseline.json";
const DEFAULT_REF = "origin/main";

/** @typedef {{ name: string, root: string }} ScopeDef */

export const DEFAULT_SCOPES = /** @type {ScopeDef[]} */ ([
  { name: "pwa", root: "apps/pwa/src/features" },
  { name: "hub", root: "apps/hub/src/features" },
  { name: "core", root: "packages/core/src/modules" },
]);

const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[^'"\n]+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|export\s+\*\s+from\s+['"]([^'"]+)['"]/g;

const SOURCE_EXT = /\.(?:[cm]?[jt]sx?)$/;

/**
 * Tarjan SCC. Returns every component; callers filter cycles.
 * @param {Map<string, Set<string>>} graph
 * @returns {string[][]}
 */
export function tarjanScc(graph) {
  let index = 0;
  const stack = [];
  const onStack = new Set();
  const indices = new Map();
  const lowlink = new Map();
  const sccs = [];

  function strongconnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!indices.has(w)) {
        strongconnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }
    if (lowlink.get(v) === indices.get(v)) {
      const scc = [];
      for (;;) {
        const w = stack.pop();
        onStack.delete(w);
        scc.push(w);
        if (w === v) break;
      }
      sccs.push(scc);
    }
  }

  for (const v of graph.keys()) {
    if (!indices.has(v)) strongconnect(v);
  }
  return sccs;
}

/** Strip block/line comments so import regex does not hit strings in comments. */
export function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * Collect import/export specifiers including `import type` and dynamic import().
 * @param {string} src
 * @returns {string[]}
 */
export function extractImportSpecs(src) {
  const cleaned = stripComments(src);
  const out = [];
  for (const m of cleaned.matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec) out.push(spec);
  }
  return out;
}

function walkSources(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === "dist") continue;
      walkSources(p, out);
    } else if (SOURCE_EXT.test(name) && !name.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Resolve a relative import to an existing source file, or null.
 * @param {string} fromFile
 * @param {string} spec
 * @param {{ existsSync?: typeof existsSync, statSync?: typeof statSync }} [fs]
 */
export function resolveRelativeImport(fromFile, spec, fs = { existsSync, statSync }) {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.cjs`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
    join(base, "index.js"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        if (fs.statSync(c).isFile()) return c;
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

/**
 * Build a directed feature/module graph from a features-root directory.
 * Nodes = immediate child directories. Edge A→B if a file under A imports a file under B
 * (relative path, including type-only imports).
 *
 * @param {string} featuresRoot absolute path
 * @param {{ readFileSync?: typeof readFileSync, readdirSync?: typeof readdirSync, existsSync?: typeof existsSync, statSync?: typeof statSync }} [fs]
 * @returns {{ graph: Map<string, Set<string>>, nodes: string[], missing: boolean }}
 */
export function buildFeatureGraph(featuresRoot, fs = { readFileSync, readdirSync, existsSync, statSync }) {
  if (!fs.existsSync(featuresRoot)) {
    return { graph: new Map(), nodes: [], missing: true };
  }
  const nodes = fs
    .readdirSync(featuresRoot)
    .filter((n) => {
      try {
        return fs.statSync(join(featuresRoot, n)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort();
  const graph = new Map(nodes.map((n) => [n, new Set()]));
  const rootPrefix = featuresRoot.endsWith(sep) ? featuresRoot : featuresRoot + sep;

  for (const file of walkSources(featuresRoot)) {
    const rel = relative(featuresRoot, file);
    const from = rel.split(sep)[0];
    if (!from || !graph.has(from)) continue;
    let src;
    try {
      src = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const spec of extractImportSpecs(src)) {
      const resolved = resolveRelativeImport(file, spec, fs);
      if (!resolved) continue;
      if (!resolved.startsWith(rootPrefix) && resolved !== featuresRoot) continue;
      const to = relative(featuresRoot, resolved).split(sep)[0];
      if (to && to !== from && graph.has(to)) graph.get(from).add(to);
    }
  }
  return { graph, nodes, missing: false };
}

/**
 * Largest cyclic SCC size: multi-node SCCs, or a single node with a self-loop.
 * No cycles → 0.
 * @param {Map<string, Set<string>>} graph
 * @returns {{ maxScc: number, cycles: string[][] }}
 */
export function largestCycleScc(graph) {
  const sccs = tarjanScc(graph);
  const cycles = [];
  for (const scc of sccs) {
    if (scc.length > 1) {
      cycles.push([...scc].sort());
      continue;
    }
    const [only] = scc;
    if (only && graph.get(only)?.has(only)) cycles.push([only]);
  }
  cycles.sort((a, b) => b.length - a.length || a.join(",").localeCompare(b.join(",")));
  return { maxScc: cycles[0]?.length ?? 0, cycles };
}

/**
 * @param {unknown} raw
 * @returns {Record<string, number>}
 */
export function parseBaseline(raw) {
  if (raw == null || raw === "") return {};
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const scopes = parsed?.scopes ?? parsed;
  if (!scopes || typeof scopes !== "object" || Array.isArray(scopes)) {
    throw new Error("Baseline muss { scopes: { <name>: number } } sein");
  }
  /** @type {Record<string, number>} */
  const out = {};
  for (const [k, v] of Object.entries(scopes)) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      throw new Error(`Baseline-Wert für ${k} muss eine nicht-negative Zahl sein`);
    }
    out[k] = v;
  }
  return out;
}

export function readBaselineFile(path) {
  if (!existsSync(path)) throw new Error(`Baseline fehlt: ${path}`);
  return parseBaseline(readFileSync(path, "utf8"));
}

/** @returns {Record<string, number> | null} */
export function readBaselineAtRef(ref, { root = REPO, rel = BASELINE_REL, execFile = execFileSync } = {}) {
  try {
    const raw = execFile("git", ["show", `${ref}:${rel}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return parseBaseline(raw);
  } catch (err) {
    const msg = String(err?.stderr ?? err?.message ?? err);
    if (/does not exist|exists on disk, but not in|Path .* does not exist|fatal: path/i.test(msg) || err?.status === 128) {
      return null;
    }
    throw err;
  }
}

/**
 * Measured maxSCC must be ≤ local baseline; local baseline must be ≤ ref baseline
 * (when the file exists on the ref).
 *
 * @returns {{ ok: boolean, detail: string, measured: Record<string, number>, baseline: Record<string, number>, refBaseline: Record<string, number> | null, cycles: Record<string, string[][]> }}
 */
export function compareFeatureCycles({ measured, baseline, refBaseline, ref = DEFAULT_REF }) {
  const problems = [];
  const allKeys = new Set([...Object.keys(measured), ...Object.keys(baseline)]);
  if (refBaseline) {
    for (const k of Object.keys(refBaseline)) allKeys.add(k);
  }

  for (const name of [...allKeys].sort()) {
    const cur = measured[name] ?? 0;
    const allowed = baseline[name];
    if (allowed == null) {
      problems.push(`Scope ${name}: gemessen ${cur}, fehlt in Baseline`);
      continue;
    }
    if (cur > allowed) {
      problems.push(`Scope ${name}: größte SCC wuchs ${cur} > Baseline ${allowed}`);
    }
    if (refBaseline && Object.prototype.hasOwnProperty.call(refBaseline, name)) {
      const baseAllowed = refBaseline[name];
      if (allowed > baseAllowed) {
        problems.push(
          `Baseline für ${name} wuchs: ${allowed} > ${baseAllowed} auf ${ref}`,
        );
      }
    }
  }

  if (refBaseline == null) {
    const detail =
      problems.length === 0
        ? `gemessen ${fmtMeasured(measured)}; kein Baseline auf ${ref} (Erst-Einführung)`
        : problems.join("; ");
    return {
      ok: problems.length === 0,
      detail,
      measured,
      baseline,
      refBaseline,
      cycles: {},
    };
  }

  return {
    ok: problems.length === 0,
    detail:
      problems.length === 0
        ? `gemessen ${fmtMeasured(measured)} (≤ Baseline, ≤ ${ref})`
        : problems.join("; "),
    measured,
    baseline,
    refBaseline,
    cycles: {},
  };
}

function fmtMeasured(measured) {
  return Object.entries(measured)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
}

/**
 * @param {{ root?: string, scopes?: ScopeDef[], rel?: string, ref?: string, execFile?: typeof execFileSync }} [opts]
 */
export function checkFeatureCycles({
  root = REPO,
  scopes = DEFAULT_SCOPES,
  rel = BASELINE_REL,
  ref = DEFAULT_REF,
  execFile = execFileSync,
} = {}) {
  /** @type {Record<string, number>} */
  const measured = {};
  /** @type {Record<string, string[][]>} */
  const cycles = {};
  /** @type {Record<string, { nodes: number, edges: number, missing: boolean }>} */
  const meta = {};

  for (const scope of scopes) {
    const abs = join(root, scope.root);
    const { graph, nodes, missing } = buildFeatureGraph(abs);
    const { maxScc, cycles: scopeCycles } = largestCycleScc(graph);
    measured[scope.name] = maxScc;
    cycles[scope.name] = scopeCycles;
    let edges = 0;
    for (const s of graph.values()) edges += s.size;
    meta[scope.name] = { nodes: nodes.length, edges, missing };
  }

  const baseline = readBaselineFile(join(root, rel));
  const refBaseline = readBaselineAtRef(ref, { root, rel, execFile });
  const cmp = compareFeatureCycles({ measured, baseline, refBaseline, ref });
  return { ...cmp, cycles, meta };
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
  const result = checkFeatureCycles({ ref });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`check:feature-cycles: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
    for (const [name, list] of Object.entries(result.cycles)) {
      const top = list[0];
      if (top) {
        console.log(`  ${name}: maxSCC=${top.length} [${top.join(", ")}]`);
      } else {
        const m = result.meta?.[name];
        const note = m?.missing ? " (Ordner fehlt)" : "";
        console.log(`  ${name}: maxSCC=0${note}`);
      }
    }
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
