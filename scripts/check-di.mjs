#!/usr/bin/env node
/**
 * EPIC-P101 T101.33 / P112 T112.6 — DI-Pruefungen D4, D4b, D5, D9.
 * TypeScript-Compiler-API, keine neue Abhaengigkeit.
 *
 * D4: Feature-index.ts exportiert createXxxFeature(deps) mit genau einem
 *     Parameter; alle Felder des Deps-Typs Pflicht (kein ?, kein | undefined).
 * D4b: jedes Feld des Deps-Typs wird in der Fabrik gelesen (N10); Startbaseline
 *     `.di-d4b-baseline.json` (nur schrumpfen).
 * D5: keine Methoden enable* / inject* / set*Deps in Feature-Baeumen.
 * D9: je Datei in composition/disabled/ ein Test, der "nicht eingerichtet" prueft.
 *
 * Scope: Vier-Schichten-Features unter apps/hub|pwa/src/features und
 * Hub-Composition. Flache Alt-Features (PWA bis Phase 1) sind ausgenommen.
 *
 * Aufruf: node scripts/check-di.mjs [--root DIR] [--json]
 */
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const D4B_BASELINE = ".di-d4b-baseline.json";

export const FACTORY_RE = /^create[A-Z][A-Za-z0-9]*Feature$/;
export const LATE_INJECT_RE = /^(?:enable[A-Z]\w*|inject[A-Z]\w*|set\w*Deps)$/;
export const NICHT_EINRICHTET_RE = /nicht eingerichtet/i;

/** @param {{ file: string, field: string }} a */
export function d4bKey(a) {
  return `${a.file}\0${a.field}`;
}

const LAYER_DIRS = new Set(["domain", "application", "presentation", "infrastructure"]);
const SKIP_DIR = new Set([
  "node_modules",
  "dist",
  "test-results",
  "playwright-report",
  ".cache",
  "data",
]);

/**
 * @param {string} root
 * @param {string} relPosix
 */
export function isFourLayerFeatureDir(root, relPosix) {
  const abs = join(root, ...relPosix.split("/"));
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return false;
  for (const name of readdirSync(abs)) {
    if (LAYER_DIRS.has(name) && statSync(join(abs, name)).isDirectory()) return true;
  }
  return false;
}

/**
 * @param {string} root
 * @returns {string[]} absolute paths to feature index.ts files (four-layer only)
 */
export function listFeatureIndexFiles(root) {
  /** @type {string[]} */
  const out = [];
  for (const app of ["hub", "pwa"]) {
    const featuresRoot = join(root, "apps", app, "src", "features");
    if (!existsSync(featuresRoot)) continue;
    for (const name of readdirSync(featuresRoot)) {
      const featureDir = join(featuresRoot, name);
      let st;
      try {
        st = statSync(featureDir);
      } catch {
        continue;
      }
      if (!st.isDirectory()) continue;
      const relFeature = relative(root, featureDir).split(sep).join("/");
      if (!isFourLayerFeatureDir(root, relFeature)) continue;
      const index = join(featureDir, "index.ts");
      if (existsSync(index)) out.push(index);
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/**
 * All .ts/.tsx under four-layer feature trees (incl. index.ts).
 * @param {string} root
 */
export function listFeatureSourceFiles(root) {
  /** @type {string[]} */
  const out = [];
  for (const app of ["hub", "pwa"]) {
    const featuresRoot = join(root, "apps", app, "src", "features");
    if (!existsSync(featuresRoot)) continue;
    for (const name of readdirSync(featuresRoot)) {
      const featureDir = join(featuresRoot, name);
      let st;
      try {
        st = statSync(featureDir);
      } catch {
        continue;
      }
      if (!st.isDirectory()) continue;
      const relFeature = relative(root, featureDir).split(sep).join("/");
      if (!isFourLayerFeatureDir(root, relFeature)) continue;
      walkTs(featureDir, out);
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/**
 * @param {string} dir
 * @param {string[]} out
 */
function walkTs(dir, out) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const p = join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkTs(p, out);
      continue;
    }
    if (!st.isFile()) continue;
    if (name.endsWith(".d.ts")) continue;
    if (name.endsWith(".ts") || name.endsWith(".tsx")) out.push(p);
  }
}

/**
 * @param {string} root
 * @returns {string[]} absolute paths under composition/disabled/*.ts
 */
export function listDisabledModules(root) {
  const dir = join(root, "apps", "hub", "src", "composition", "disabled");
  if (!existsSync(dir)) return [];
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".ts") || name.endsWith(".d.ts")) continue;
    if (name.endsWith(".test.ts")) continue;
    const p = join(dir, name);
    if (statSync(p).isFile()) out.push(p);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/**
 * @param {string} root
 * @returns {string[]} absolute test file paths under apps/hub
 */
export function listHubTestFiles(root) {
  /** @type {string[]} */
  const out = [];
  const roots = [
    join(root, "apps", "hub", "test"),
    join(root, "apps", "hub", "src"),
  ];
  for (const r of roots) {
    if (!existsSync(r)) continue;
    (function walk(dir) {
      for (const name of readdirSync(dir)) {
        if (SKIP_DIR.has(name) || name === "fixtures") continue;
        const p = join(dir, name);
        let st;
        try {
          st = statSync(p);
        } catch {
          continue;
        }
        if (st.isDirectory()) {
          walk(p);
          continue;
        }
        if (!st.isFile()) continue;
        if (/\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/.test(name) || name === "composition.test.ts") {
          out.push(p);
        }
      }
    })(r);
  }
  return out;
}

/**
 * @param {ts.TypeNode | undefined} type
 * @param {ts.SourceFile} sf
 * @returns {boolean} true if type allows undefined via union
 */
export function typeAllowsUndefined(type, sf) {
  if (!type) return false;
  if (ts.isUnionTypeNode(type)) {
    return type.types.some((t) => {
      const text = t.getText(sf).trim();
      return text === "undefined" || typeAllowsUndefined(t, sf);
    });
  }
  return false;
}

/**
 * Resolve the object type literal behind a parameter type (direct or via
 * exported/local interface/type alias in the same file).
 * @param {ts.TypeNode | undefined} type
 * @param {ts.SourceFile} sf
 * @returns {ts.TypeElement[] | null}
 */
export function resolveObjectMembers(type, sf) {
  if (!type) return null;
  if (ts.isTypeLiteralNode(type)) return [...type.members];
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
    const name = type.typeName.text;
    for (const stmt of sf.statements) {
      if (ts.isInterfaceDeclaration(stmt) && stmt.name.text === name) {
        return [...stmt.members];
      }
      if (
        ts.isTypeAliasDeclaration(stmt) &&
        stmt.name.text === name &&
        ts.isTypeLiteralNode(stmt.type)
      ) {
        return [...stmt.type.members];
      }
    }
  }
  return null;
}

/**
 * @param {string} filePath
 * @param {string} source
 * @returns {{ rule: string, file: string, detail: string }[]}
 */
export function checkD4InSource(filePath, source) {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  /** @type {{ rule: string, file: string, detail: string }[]} */
  const violations = [];
  /** @type {ts.FunctionLikeDeclaration[]} */
  const factories = [];

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && FACTORY_RE.test(stmt.name.text)) {
      if (hasExportModifier(stmt)) factories.push(stmt);
    }
    if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          FACTORY_RE.test(decl.name.text) &&
          decl.initializer &&
          (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
        ) {
          factories.push(decl.initializer);
        }
      }
    }
  }

  if (factories.length === 0) {
    violations.push({
      rule: "D4",
      file: filePath,
      detail: "fehlt exportierte Fabrik createXxxFeature(deps)",
    });
    return violations;
  }

  for (const factory of factories) {
    const params = factory.parameters ?? [];
    if (params.length !== 1) {
      violations.push({
        rule: "D4",
        file: filePath,
        detail: `Fabrik braucht genau einen Parameter (hat ${params.length})`,
      });
      continue;
    }
    const param = params[0];
    if (param.questionToken) {
      violations.push({
        rule: "D4",
        file: filePath,
        detail: "Deps-Parameter darf nicht optional sein (?)",
      });
    }
    if (typeAllowsUndefined(param.type, sf)) {
      violations.push({
        rule: "D4",
        file: filePath,
        detail: "Deps-Parameter darf nicht `| undefined` sein",
      });
    }
    const members = resolveObjectMembers(param.type, sf);
    if (!members) {
      violations.push({
        rule: "D4",
        file: filePath,
        detail: "Deps-Typ muss Interface/Type-Literal im selben File sein",
      });
      continue;
    }
    for (const member of members) {
      if (!ts.isPropertySignature(member) && !ts.isPropertyDeclaration(member)) continue;
      const nameNode = member.name;
      const name = nameNode && ts.isIdentifier(nameNode) ? nameNode.text : "?";
      if (member.questionToken) {
        violations.push({
          rule: "D4",
          file: filePath,
          detail: `Deps-Feld "${name}" ist optional (?)`,
        });
      }
      if (typeAllowsUndefined(member.type, sf)) {
        violations.push({
          rule: "D4",
          file: filePath,
          detail: `Deps-Feld "${name}" erlaubt undefined`,
        });
      }
    }
  }
  return violations;
}

/**
 * @param {ts.Node} node
 */
function hasExportModifier(node) {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

/**
 * Sammelt gelesene Deps-Felder in der Fabrik (Property-Zugriff + Destructuring).
 * @param {ts.Node | undefined} node
 * @param {string} paramName
 * @param {Set<string>} reads
 */
export function collectDepsFieldReads(node, paramName, reads) {
  if (!node) return;
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === paramName &&
    ts.isIdentifier(node.name)
  ) {
    reads.add(node.name.text);
  }
  if (
    ts.isVariableDeclaration(node) &&
    node.initializer &&
    ts.isIdentifier(node.initializer) &&
    node.initializer.text === paramName &&
    ts.isObjectBindingPattern(node.name)
  ) {
    for (const el of node.name.elements) {
      if (!ts.isBindingElement(el) || !el.name || !ts.isIdentifier(el.name)) continue;
      const field =
        el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text;
      reads.add(field);
    }
  }
  // Parameter-Destructuring: createX({ a, b }: Deps)
  if (ts.isParameter(node) && ts.isObjectBindingPattern(node.name)) {
    for (const el of node.name.elements) {
      if (!ts.isBindingElement(el) || !el.name || !ts.isIdentifier(el.name)) continue;
      const field =
        el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text;
      reads.add(field);
    }
  }
  ts.forEachChild(node, (c) => collectDepsFieldReads(c, paramName, reads));
}

/**
 * D4b — ungenutzte Deps-Felder der create*Feature-Fabrik (T112.6 / N10).
 * @param {string} filePath
 * @param {string} source
 * @returns {{ file: string, field: string, param: string }[]}
 */
export function unusedDepsFieldsInSource(filePath, source) {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  /** @type {{ file: string, field: string, param: string }[]} */
  const unused = [];
  /** @type {ts.FunctionLikeDeclaration[]} */
  const factories = [];

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && FACTORY_RE.test(stmt.name.text)) {
      if (hasExportModifier(stmt)) factories.push(stmt);
    }
    if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          FACTORY_RE.test(decl.name.text) &&
          decl.initializer &&
          (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
        ) {
          factories.push(decl.initializer);
        }
      }
    }
  }

  for (const factory of factories) {
    const params = factory.parameters ?? [];
    if (params.length !== 1) continue;
    const param = params[0];
    const members = resolveObjectMembers(param.type, sf);
    if (!members) continue;

    /** @type {string[]} */
    const fields = [];
    for (const member of members) {
      if (!ts.isPropertySignature(member) && !ts.isPropertyDeclaration(member)) continue;
      if (member.name && ts.isIdentifier(member.name)) fields.push(member.name.text);
    }

    const reads = new Set();
    if (ts.isIdentifier(param.name)) {
      collectDepsFieldReads(factory.body ?? factory, param.name.text, reads);
    } else if (ts.isObjectBindingPattern(param.name)) {
      collectDepsFieldReads(param, "", reads);
    }

    const paramLabel = ts.isIdentifier(param.name) ? param.name.text : "{…}";
    for (const field of fields) {
      if (!reads.has(field)) unused.push({ file: filePath, field, param: paramLabel });
    }
  }
  return unused;
}

/**
 * @param {string} root
 * @returns {Set<string>}
 */
export function loadD4bBaseline(root) {
  const path = join(root, D4B_BASELINE);
  if (!existsSync(path)) return new Set();
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.map((e) => d4bKey({ file: e.file, field: e.field })));
  } catch {
    return new Set();
  }
}

/**
 * @param {string} filePath
 * @param {string} source
 * @returns {{ rule: string, file: string, detail: string }[]}
 */
export function checkD5InSource(filePath, source) {
  const kind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ESNext, true, kind);
  /** @type {{ rule: string, file: string, detail: string }[]} */
  const violations = [];

  /**
   * @param {ts.Node} node
   */
  function visit(node) {
    if (ts.isMethodDeclaration(node) || ts.isMethodSignature(node)) {
      const name = node.name && ts.isIdentifier(node.name) ? node.name.text : "";
      if (name && LATE_INJECT_RE.test(name)) {
        violations.push({
          rule: "D5",
          file: filePath,
          detail: `Nachinjektion-Methode "${name}"`,
        });
      }
    }
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      LATE_INJECT_RE.test(node.name.text) &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      violations.push({
        rule: "D5",
        file: filePath,
        detail: `Nachinjektion-Methode "${node.name.text}"`,
      });
    }
    if (
      ts.isPropertyDeclaration(node) &&
      node.name &&
      ts.isIdentifier(node.name) &&
      LATE_INJECT_RE.test(node.name.text) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      violations.push({
        rule: "D5",
        file: filePath,
        detail: `Nachinjektion-Methode "${node.name.text}"`,
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return violations;
}

/**
 * @param {string} root
 * @param {string} disabledAbs
 * @param {string[]} testFiles
 * @param {(p: string) => string} [read]
 */
export function checkD9ForModule(root, disabledAbs, testFiles, read = (p) => readFileSync(p, "utf8")) {
  const rel = relative(root, disabledAbs).split(sep).join("/");
  const base = disabledAbs.split(sep).pop()?.replace(/\.tsx?$/, "") ?? "";
  const needlePath = `disabled/${base}`;
  for (const test of testFiles) {
    let text;
    try {
      text = read(test);
    } catch {
      continue;
    }
    if (!NICHT_EINRICHTET_RE.test(text)) continue;
    if (
      text.includes(needlePath) ||
      text.includes(`composition/disabled/${base}`) ||
      new RegExp(`\\b${escapeRe(base)}\\b`).test(text)
    ) {
      return null;
    }
  }
  return {
    rule: "D9",
    file: rel,
    detail: `kein Test mit „nicht eingerichtet“ für ${needlePath}`,
  };
}

/**
 * @param {string} s
 */
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {{ root?: string, readFile?: (p: string) => string }} [opts]
 */
export function checkDi({ root = REPO, readFile = (p) => readFileSync(p, "utf8") } = {}) {
  /** @type {{ rule: string, file: string, detail: string }[]} */
  const violations = [];
  /** @type {{ file: string, field: string, param: string }[]} */
  const unusedDeps = [];
  const baseline = loadD4bBaseline(root);

  for (const indexAbs of listFeatureIndexFiles(root)) {
    const rel = relative(root, indexAbs).split(sep).join("/");
    const source = readFile(indexAbs);
    for (const v of checkD4InSource(rel, source)) {
      violations.push({ ...v, file: rel });
    }
    for (const u of unusedDepsFieldsInSource(rel, source)) {
      unusedDeps.push(u);
      if (!baseline.has(d4bKey(u))) {
        violations.push({
          rule: "D4b",
          file: u.file,
          detail: `Deps-Feld "${u.field}" wird in create*Feature nicht gelesen`,
        });
      }
    }
  }

  for (const abs of listFeatureSourceFiles(root)) {
    const rel = relative(root, abs).split(sep).join("/");
    const source = readFile(abs);
    for (const v of checkD5InSource(rel, source)) {
      violations.push({ ...v, file: rel });
    }
  }

  const tests = listHubTestFiles(root);
  for (const disabled of listDisabledModules(root)) {
    const hit = checkD9ForModule(root, disabled, tests, readFile);
    if (hit) violations.push(hit);
  }

  unusedDeps.sort((a, b) => a.file.localeCompare(b.file) || a.field.localeCompare(b.field));
  violations.sort((a, b) => a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file) || a.detail.localeCompare(b.detail));
  return {
    ok: violations.length === 0,
    violations,
    unusedDeps,
    n10: { value: unusedDeps.length, entries: unusedDeps },
    detail:
      violations.length === 0
        ? `D4/D4b/D5/D9 OK (N10=${unusedDeps.length})`
        : `${violations.length} Verstoß/Verstöße: ${violations
            .slice(0, 5)
            .map((v) => `${v.rule} ${v.file}`)
            .join("; ")}`,
  };
}

function parseArgs(argv) {
  let root = REPO;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root" && argv[i + 1]) root = argv[++i];
    else if (argv[i] === "--json") json = true;
  }
  return { root, json };
}

function main() {
  const { root, json } = parseArgs(process.argv.slice(2));
  const result = checkDi({ root });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`check:di: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
    if (!result.ok) {
      for (const v of result.violations.slice(0, 30)) {
        console.error(`  [${v.rule}] ${v.file}: ${v.detail}`);
      }
      if (result.violations.length > 30) {
        console.error(`  … und ${result.violations.length - 30} weitere`);
      }
    }
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
