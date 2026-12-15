// EPIC-P112 T112.104: Eigentümer-Regel für PWA-Texte (R6) — gemeinsame Basis für
// Katalog-Umordnung (i18n-relocate.mjs), Codemod (i18n-codemod.mjs), Generator
// (i18n-feature-gen.mjs) und Wächter (check-i18n.mjs).
//
// Regel (Koordinationsentscheidung 14.12.2026): Ein Text gehört dem, der ihn
// anzeigt; der Schlüssel-Präfix nennt den Eigentümer. Je Katalog-Eintrag, in dieser
// Reihenfolge:
//   1. Vertrag (Hub sendet den Schlüssel, errorText, matchForms)  → shared common, Name bleibt.
//   2. Mehrere Aufrufer-Ordner                                    → shared common, Name bleibt.
//   3. `common.*` ist gemeinsamer Wortschatz (M1 b)              → bleibt common.
//   4. Genau ein Aufrufer-Ordner                                  → dessen i18n.ts; fremdes Präfix wird umbenannt.
//   5. Kein Aufrufer (auch nicht dynamisch, nicht in Tests)      → tot, wird entfernt.
// Ausnahmen der Plausibilitätsprüfung stehen mit Grund in OWN_PREFIXES / TO_COMMON.
// Alle Funktionen nehmen `repo` (Standard: Repo-Wurzel), damit Tests Fixtures fahren können.
// Keine Abhängigkeit außer node:fs/node:path/typescript.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
export const PWA_SRC = "apps/pwa/src";
export const PWA_TEST = "apps/pwa/test";
export const SHARED_I18N = `${PWA_SRC}/shared/i18n`;
export const CATALOG_DIR = "scripts/i18n-catalog";
/** Katalog-Dateien, die shared common erzeugen (notifications = Hub-Vertrag). */
export const COMMON_CATALOGS = Object.freeze(["common.json", "notifications.json"]);
export const FEATURE_CATALOG = "features.json";
/** Dateien, die unter shared/i18n bleiben dürfen (N14). */
export const SHARED_I18N_KEEP = Object.freeze(["index.ts", "format.ts", "day-label.ts", "de.ts", "en.ts", "de/common.ts", "en/common.ts"]);

/**
 * Eigene Namensräume je Eigentümer (Präfix ≠ Ordnername). Ein Schlüssel mit
 * einem dieser Präfixe gilt im Ordner `owner` als nicht fremd und behält seinen Namen.
 * Präfixe mit Punkt gelten vor dem kürzeren (längster Treffer zuerst).
 */
export const OWN_PREFIXES = Object.freeze({
  app: { owner: "app", art: "Namensraum app gehört app/ (kein Feature-Ordner gleichen Namens)" },
  dock: { owner: "app", art: "M1 (b)" },
  windows: { owner: "app", art: "M1 (b)" },
  shell: { owner: "app", art: "M1 (b): Texte der app/shell/*" },
  quick: { owner: "app", art: "M1 (b)" },
  tokengate: { owner: "app", art: "Plausibilität: TokenGate.tsx liegt in app/; „app.wrong_part1“ wäre doppeltdeutig" },
  newsession: { owner: "new-session", art: "T112.60: zweite Schreibweise der Feature-Id" },
  tts: { owner: "settings", art: "Plausibilität: „settings.url“/„settings.language“ wären im Namensraum settings doppeldeutig" },
  "inference.settings": { owner: "settings", art: "Plausibilität: „settings.settings.url“ wäre doppelt" },
});

/**
 * Schlüssel, die nach der Regel einem einzelnen Aufrufer gehören, aber im Zweifel
 * gemeinsamer Wortschatz sind (Navigations-Etikett einer Shell für eine Seite
 * eines anderen Ordners). Bleiben mit Name in shared common.
 */
export const TO_COMMON = Object.freeze({
  "pentest.title": "Seitennamen zeigt app/shell/ToolPane.tsx",
  "evaluation.tab": "Tab-Etikett zeigt features/statistics/presentation/StatisticsPage.tsx",
  "dock.aimetrics": "Tab-Etikett zeigt features/statistics/presentation/StatisticsPage.tsx",
  "mockups.dock_title": "Dock-Tooltip für die Entwurfs-Seite zeigt app/Dock.tsx",
});

/** Schlüssel-Präfixe, die der Hub nach Namen sendet bzw. die zur Laufzeit aus Codes entstehen. */
export const CONTRACT_PREFIXES = Object.freeze(["notification.", "error."]);

/**
 * `matchForms(key)` (Schnellsuche) schlägt zur Laufzeit im shared Katalog nach —
 * seine Schlüssel sind Vertrag. Quelle: TOOLS/COMMANDS in
 * apps/pwa/src/features/commands/application/quick.ts (Wächter: check-i18n.test.mjs).
 */
export const MATCH_FORMS_SOURCE = `${PWA_SRC}/features/commands/application/quick.ts`;
export const MATCH_FORMS_KEYS = Object.freeze([
  "quick.tool_start",
  "quick.tool_discovered",
  "common.new_session",
  "common.approvals",
  "app.swarms",
  "common.media",
  "common.notes",
  "common.automations",
  "common.settings",
  "common.provider_status",
  "desktop.pc",
  "common.metrics",
  "common.terminal",
  "quick.cmd_show_waiting",
  "quick.cmd_start_codex",
  "quick.cmd_answer_there",
  "quick.cmd_correct_text",
]);

export function contractReason(key) {
  if (key.startsWith("notification.")) return "Vertrag: Hub sendet messageKey (NotificationMessageKey)";
  if (key.startsWith("error.")) return "Vertrag: errorText(code) bildet error.<code> zur Laufzeit";
  if (MATCH_FORMS_KEYS.includes(key)) return "Vertrag: matchForms schlägt im shared Katalog nach (Schnellsuche)";
  return null;
}

export function namespaceOf(key) {
  return key.split(".")[0];
}

/** Eigentümer-Ordner eines Namensraums: eigene Präfixe (längster Treffer) vor Feature-Id. */
export function ownerOfNamespace(namespace, repo = REPO) {
  const dotted = Object.keys(OWN_PREFIXES)
    .filter((p) => p.includes(".") && namespace.startsWith(p))
    .sort((a, b) => b.length - a.length)[0];
  if (dotted) return OWN_PREFIXES[dotted].owner;
  if (OWN_PREFIXES[namespace]) return OWN_PREFIXES[namespace].owner;
  if (existsSync(join(repo, PWA_SRC, "features", namespace))) return namespace;
  return null;
}

/** Eigentümer-Ordner einer Datei (relativ zum Repo, POSIX). */
export function ownerOfFile(rel) {
  const m = rel.match(/^apps\/pwa\/src\/features\/([^/]+)\//);
  if (m) return { kind: "prod", owner: m[1] };
  if (rel.startsWith(`${PWA_SRC}/app/`)) return { kind: "prod", owner: "app" };
  if (rel.startsWith(`${PWA_SRC}/shared/`)) return { kind: "prod", owner: "shared" };
  const t = rel.match(/^apps\/pwa\/test\/features\/([^/]+)\//);
  if (t) return { kind: "test", owner: t[1] };
  if (rel.startsWith(`${PWA_TEST}/`)) return { kind: "test", owner: "test" };
  return { kind: "other", owner: rel };
}

export function ownsPrefix(owner, namespace, repo = REPO) {
  return ownerOfNamespace(namespace, repo) === owner;
}

export function pascal(id) {
  return id
    .split(/[-_]/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
}

/** Name der Übersetzungsfunktion eines Eigentümers (vault behält `tv`, Pilot T112.69). */
export function fnName(owner) {
  return owner === "vault" ? "tv" : `t${pascal(owner)}`;
}

export function dynName(owner) {
  return `${fnName(owner)}Dynamic`;
}

export function keyTypeName(owner) {
  return `${pascal(owner)}I18nKey`;
}

export function i18nRelPath(owner) {
  return owner === "app" ? `${PWA_SRC}/app/i18n.ts` : `${PWA_SRC}/features/${owner}/i18n.ts`;
}

/** Relativer Import (mit .ts) von einer Datei zum i18n-Modul eines Eigentümers. */
export function importSpec(fromRel, owner) {
  const spec = relative(dirname(fromRel), i18nRelPath(owner)).split("\\").join("/");
  return spec.startsWith(".") ? spec : `./${spec}`;
}

/* ------------------------------------------------------------ Katalog-Dateien */

export function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Einzug einer Katalog-Datei (1 oder 2 Leerzeichen), damit Umschreiben nicht alles neu formatiert. */
export function jsonIndent(text) {
  const m = text.match(/^[{[]\n([ \t]+)"/);
  return m ? Math.min(2, m[1].length) : 2;
}

export function catalogPath(name, repo = REPO) {
  return join(repo, CATALOG_DIR, name);
}

/** Einträge einer Katalog-Datei, eindeutig je Schlüssel (erste Nennung gewinnt). */
export function catalogEntries(doc) {
  const map = new Map();
  for (const e of doc.entries) if (!map.has(e.key)) map.set(e.key, e);
  return [...map.values()];
}

/** Kanonische Dateiform: Einträge nach Schlüssel, Feldfolge key/match/de/en/only/params. */
export function formatCatalog(doc, indent = 2) {
  const entries = [...doc.entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map((e) => {
    const out = { key: e.key };
    if ("match" in e) out.match = e.match ?? null;
    out.de = e.de;
    out.en = e.en;
    if (e.only) out.only = e.only;
    if (e.params) out.params = e.params;
    return out;
  });
  return `${JSON.stringify({ area: doc.area, entries }, null, indent)}\n`;
}

/* --------------------------------------------------- Laufzeit-Kataloge (AST) */

/** Schlüssel → Text aus einem Objektliteral mit String-Literal-Schlüsseln und -Werten. */
export function readObjectStrings(file) {
  const out = new Map();
  if (!existsSync(file)) return out;
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ESNext, true);
  (function visit(n) {
    if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name) && ts.isStringLiteral(n.initializer)) out.set(n.name.text, n.initializer.text);
    ts.forEachChild(n, visit);
  })(sf);
  return out;
}

function readGeneratedFeature(file, lang) {
  const out = new Map();
  if (!existsSync(file)) return out;
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ESNext, true);
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || d.name.text !== lang || !d.initializer) continue;
      let init = d.initializer;
      while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
      if (!ts.isObjectLiteralExpression(init)) continue;
      for (const p of init.properties) if (ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name) && ts.isStringLiteral(p.initializer)) out.set(p.name.text, p.initializer.text);
    }
  }
  return out;
}

/**
 * Texte, die zur Laufzeit ausgeliefert werden: die Dateien unter shared/i18n
 * (vor T112.104 von Hand weitergepflegt) und die Feature-i18n. Vor der Umordnung
 * sind sie die Quelle für Schlüssel, die im Katalog fehlen.
 * Rückgabe: Map key → { de, en, where }.
 */
export function readRuntimeTexts(repo = REPO) {
  const out = new Map();
  const put = (k, lang, v, where) => {
    if (!out.has(k)) out.set(k, { where });
    out.get(k)[lang] = v;
  };
  const root = join(repo, SHARED_I18N);
  for (const lang of ["de", "en"]) {
    const dir = join(root, lang);
    if (existsSync(dir)) {
      for (const name of readdirSync(dir).sort()) {
        if (name.endsWith(".ts")) for (const [k, v] of readObjectStrings(join(dir, name))) put(k, lang, v, `${SHARED_I18N}/${lang}/${name}`);
      }
    }
    for (const [k, v] of readObjectStrings(join(root, `${lang}.ts`))) put(k, lang, v, `${SHARED_I18N}/${lang}.ts`);
  }
  const features = join(repo, PWA_SRC, "features");
  if (existsSync(features)) {
    for (const name of readdirSync(features).sort()) {
      const file = join(features, name, "i18n.ts");
      for (const lang of ["de", "en"]) for (const [k, v] of readGeneratedFeature(file, lang)) put(k, lang, v, `${PWA_SRC}/features/${name}/i18n.ts`);
    }
  }
  const app = join(repo, PWA_SRC, "app", "i18n.ts");
  for (const lang of ["de", "en"]) for (const [k, v] of readGeneratedFeature(app, lang)) put(k, lang, v, `${PWA_SRC}/app/i18n.ts`);
  return out;
}

/* ----------------------------------------------------------- Aufrufer-Scan */

const FEATURE_I18N_RE = /^apps\/pwa\/src\/features\/([^/]+)\/i18n\.ts$/;

export function listSourceFiles(root, exts = [".ts", ".tsx"]) {
  const out = [];
  if (!existsSync(root)) return out;
  const walkDir = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name !== "node_modules") walkDir(p);
      } else if (exts.some((e) => name.endsWith(e)) && !name.endsWith(".d.ts")) out.push(p);
    }
  };
  walkDir(root);
  return out;
}

function resolveRepo(repo, fromRel, spec) {
  return relative(repo, resolve(dirname(join(repo, fromRel)), spec)).split("\\").join("/");
}

/**@param {ts.Node} n*/
function unwrap(n) {
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n)) n = n.expression;
  return n;
}

/** Deklariert dieser Knoten (Parameter, Variable, Funktion, Klasse, Catch, Bindungselement) den Namen `name`? */
function declaresName(node, name) {
  const n = node;
  if (ts.isVariableDeclarationList(n)) return n.declarations.some((d) => declaresName(d, name));
  if (ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) {
    if (ts.isIdentifier(n.name)) return n.name.text === name;
    let hit = false;
    (function deep(x) {
      ts.forEachChild(x, (y) => {
        if (ts.isBindingElement(y) && ts.isIdentifier(y.name) && y.name.text === name) hit = true;
        deep(y);
      });
    })(n.name);
    return hit;
  }
  if (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) return n.name?.text === name;
  if (ts.isCatchClause(n) && n.variableDeclaration) return declaresName(n.variableDeclaration, name);
  return false;
}

/** Schattung: deklariert ein umschließender Funktions-/Blockbereich `name` vor dieser Stelle? */
function isShadowed(sf, ident) {
  const name = ident.text;
  const pos = ident.getStart(sf);
  for (let p = ident.parent; p; p = p.parent) {
    if (ts.isFunctionLike(p) && p.parameters.some((prm) => declaresName(prm, name))) return true;
    if (ts.isBlock(p) || ts.isSourceFile(p) || ts.isModuleBlock(p)) {
      for (const st of p.statements) {
        if (st.getStart(sf) >= pos) break;
        if (ts.isVariableStatement(st) && declaresName(st.declarationList, name)) return true;
        if (declaresName(st, name)) return true;
      }
    }
    if ((ts.isForOfStatement(p) || ts.isForInStatement(p) || ts.isForStatement(p)) && p.initializer && ts.isVariableDeclarationList(p.initializer) && declaresName(p.initializer, name)) return true;
    if (ts.isCatchClause(p) && declaresName(p, name)) return true;
  }
  return false;
}

/** Name in Deklarations-/Mitglieds-/Typ-Position (kein Wert-Bezug auf eine Import-Bindung). */
function isNamePosition(n) {
  const p = n.parent;
  if (!p) return false;
  if (ts.isPropertyAccessExpression(p) && p.name === n) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isMethodSignature(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) || ts.isJsxAttribute(p) || ts.isTypeParameterDeclaration(p) || ts.isEnumMember(p) || ts.isNamedTupleMember(p) || ts.isLabeledStatement(p)) && p.name === n) return true;
  if (ts.isBindingElement(p) && p.propertyName === n) return true;
  return ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isTypeReferenceNode(p) || ts.isExpressionWithTypeArguments(p) || ts.isTypeQueryNode(p);
}

function keyArg(arg) {
  if (!arg) return { kind: "none" };
  if (ts.isStringLiteralLike(arg)) return { kind: "lit", keys: [arg.text] };
  if (ts.isTemplateExpression(arg)) return { kind: "tpl", head: arg.head.text };
  if (ts.isConditionalExpression(arg)) {
    const w = keyArg(unwrap(arg.whenTrue));
    const f = keyArg(unwrap(arg.whenFalse));
    if (w.kind === "lit" && f.kind === "lit") return { kind: "cond", keys: [...w.keys, ...f.keys] };
  }
  return { kind: "dyn" };
}

/** Liefert `rel`, wenn `node` ein `import("…")`-Aufruf mit literalem Pfad ist, sonst null. */
function dynamicImportSpec(node, repo, rel) {
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword || !node.arguments[0] || !ts.isStringLiteralLike(node.arguments[0])) return null;
  return resolveRepo(repo, rel, node.arguments[0].text);
}

function isI18nFnName(imported) {
  return imported === "t" || imported === "tv" || /^t[A-Z][A-Za-z0-9]*(Dynamic)?$/.test(imported);
}

/**
 * i18n-Bezüge einer Datei: Bindungen (statisch und `const { t } = await import(…)`),
 * Aufrufe mit Schlüssel-Art, Schlüssel-Literale.
 * @returns {null | {
 *   rel: string, owner: {kind: string, owner: string}, sf: ts.SourceFile,
 *   bindings: Map<string, {fn: "t"|"feature", owner?: string, imported: string, path: string, decl: ts.Node, el?: ts.ImportSpecifier, dyn?: ts.VariableDeclaration}>,
 *   calls: Array<{ callee: ts.Identifier, local: string, binding: object, kind: string, keys?: string[], head?: string, nodes?: ts.Node[], arg?: ts.Node, line: number }>,
 *   bareRefs: Map<string, number>, literals: Array<{node: ts.Node, text: string}>
 * }}
 */
export function scanFile(rel, sf, { facades, repo = REPO }) {
  const bindings = new Map();
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && st.importClause && st.moduleSpecifier?.text.startsWith(".")) {
      const target = resolveRepo(repo, rel, st.moduleSpecifier.text);
      const nb = st.importClause.namedBindings;
      if (!nb || !ts.isNamedImports(nb)) continue;
      const m = target.match(FEATURE_I18N_RE);
      for (const el of nb.elements) {
        const imported = (el.propertyName ?? el.name).text;
        const shared = target === `${SHARED_I18N}/index.ts` ? "direct" : facades.has(target) ? "facade" : null;
        if (imported === "t" && shared) bindings.set(el.name.text, { fn: "t", imported, path: target, decl: st, el, via: shared });
        else if (m && isI18nFnName(imported)) bindings.set(el.name.text, { fn: "feature", owner: m[1], imported, path: target, decl: st, el });
      }
    }
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (!ts.isObjectBindingPattern(d.name) || !d.initializer) continue;
        let init = d.initializer;
        while (ts.isAwaitExpression(init) || ts.isSatisfiesExpression(init) || ts.isAsExpression(init)) init = init.expression;
        const target = dynamicImportSpec(init, repo, rel);
        if (!target) continue;
        const m = target.match(FEATURE_I18N_RE);
        for (const el of d.name.elements) {
          if (!ts.isIdentifier(el.name) || el.propertyName) continue;
          const imported = el.name.text;
          const shared = target === `${SHARED_I18N}/index.ts` ? "direct" : facades.has(target) ? "facade" : null;
          if (imported === "t" && shared) bindings.set(imported, { fn: "t", imported, path: target, decl: d, dyn: d, el });
          else if (m && isI18nFnName(imported)) bindings.set(imported, { fn: "feature", owner: m[1], imported, path: target, decl: d, dyn: d, el });
        }
      }
    }
  }
  const bindingOf = (ident) => {
    const b = bindings.get(ident.text);
    return b && !isShadowed(sf, ident) ? b : null;
  };
  const calls = [];
  const literals = [];
  const bareRefs = new Map();
  (function visit(n) {
    if (ts.isStringLiteralLike(n)) literals.push({ node: n, text: n.text });
    if (ts.isIdentifier(n) && !isNamePosition(n)) {
      const b = bindingOf(n);
      if (b && !(n.parent && ts.isCallExpression(n.parent) && n.parent.expression === n)) bareRefs.set(n.text, (bareRefs.get(n.text) ?? 0) + 1);
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const b = bindingOf(n.expression);
      if (b) {
        const arg = n.arguments[0];
        const a = keyArg(arg);
        const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
        const nodes = a.kind === "lit" ? [arg] : a.kind === "cond" ? [unwrap(arg.whenTrue), unwrap(arg.whenFalse)] : undefined;
        calls.push({ callee: n.expression, local: n.expression.text, binding: b, kind: a.kind, keys: a.keys, head: a.head, nodes, arg, line });
        for (const x of n.arguments) visit(x);
        return;
      }
    }
    ts.forEachChild(n, visit);
  })(sf);
  return { rel, owner: ownerOfFile(rel), sf, bindings, calls, bareRefs, literals };
}

function isCatalogPayload(rel) {
  return rel.startsWith(`${SHARED_I18N}/de/`) || rel.startsWith(`${SHARED_I18N}/en/`) || rel === `${SHARED_I18N}/de.ts` || rel === `${SHARED_I18N}/en.ts`;
}

/**
 * Aufrufer-Scan: je Datei die i18n-Bezüge.
 * @returns {{ files: Map<string, object>, facades: Set<string> }}
 */
export function scanUsage({ roots = [PWA_SRC, PWA_TEST], repo = REPO } = {}) {
  const files = new Map();
  const facades = new Set();
  const raw = [];
  for (const root of roots) {
    // Katalog-Payloads sind Daten, keine Aufrufer; die Laufzeit (day-label.ts) schon.
    for (const file of listSourceFiles(join(repo, root))) {
      const rel = relative(repo, file).split("\\").join("/");
      if (isCatalogPayload(rel) || FEATURE_I18N_RE.test(rel) || rel === `${PWA_SRC}/app/i18n.ts`) continue;
      const kind = rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      raw.push({ rel, sf: ts.createSourceFile(rel, readFileSync(file, "utf8"), ts.ScriptTarget.ESNext, true, kind) });
    }
  }
  // Fassaden: Module, die shared `t` unter dem Namen `t` weiterreichen (auch über Stufen).
  for (let grew = true; grew; ) {
    grew = false;
    for (const { rel, sf } of raw) {
      if (facades.has(rel)) continue;
      for (const st of sf.statements) {
        if (!ts.isExportDeclaration(st) || !st.exportClause || !ts.isNamedExports(st.exportClause) || !st.moduleSpecifier?.text.startsWith(".")) continue;
        const target = resolveRepo(repo, rel, st.moduleSpecifier.text);
        if (!(target === `${SHARED_I18N}/index.ts` || facades.has(target))) continue;
        if (st.exportClause.elements.some((el) => (el.propertyName ?? el.name).text === "t")) {
          facades.add(rel);
          grew = true;
        }
      }
    }
  }
  for (const { rel, sf } of raw) {
    const scan = scanFile(rel, sf, { facades, repo });
    files.set(rel, scan);
  }
  return { files, facades };
}

/**
 * Nutzung je Schlüssel: prod = Aufrufer-Ordner → Arten; tests = Testordner.
 * @returns {Map<string, {prod: Map<string, Set<string>>, tests: Set<string>, sites: Array<{file: string, line: number, kind: string}>}>}
 */
export function usageByKey(files, known) {
  const usage = new Map();
  const use = (key, scan, how, site) => {
    if (!usage.has(key)) usage.set(key, { prod: new Map(), tests: new Set(), sites: [] });
    const u = usage.get(key);
    if (scan.owner.kind === "test") u.tests.add(scan.owner.owner);
    else if (scan.owner.kind === "prod") {
      if (!u.prod.has(scan.owner.owner)) u.prod.set(scan.owner.owner, new Set());
      u.prod.get(scan.owner.owner).add(how);
    }
    if (site) u.sites.push({ file: scan.rel, line: site.line, kind: how });
  };
  for (const scan of files.values()) {
    for (const c of scan.calls) {
      if (c.kind === "lit" || c.kind === "cond") {
        for (const k of c.keys) if (known.has(k)) use(k, scan, "aufruf", c);
      } else if (c.kind === "tpl") {
        // Familienschlüssel: alles, was mit dem statischen Kopf beginnt, ist dynamisch erreichbar
        for (const k of known) if (k.startsWith(c.head)) use(k, scan, "familie", c);
      }
    }
    for (const l of scan.literals) if (known.has(l.text)) use(l.text, scan, "literal", null);
  }
  return usage;
}

/* ------------------------------------------------------------- Zuweisung */

/**
 * Entscheidet Lage und Name eines Schlüssels.
 * @returns {{ key: string, newKey: string, target: "common"|"dead"|string, reason: string }}
 */
export function assignKey(key, usage, repo = REPO) {
  const contract = contractReason(key);
  if (contract) return { key, newKey: key, target: "common", reason: contract };
  if (TO_COMMON[key]) return { key, newKey: key, target: "common", reason: `im Zweifel gemeinsam: ${TO_COMMON[key]}` };
  const u = usage.get(key);
  const owners = u ? [...u.prod.keys()].sort() : [];
  const tests = u ? [...u.tests].sort() : [];
  if (key.startsWith("common.")) {
    if (owners.length === 0) return tests.length ? { key, newKey: key, target: "common", reason: "common: nur Tests rufen auf" } : { key, newKey: key, target: "dead", reason: "tot: kein Aufrufer" };
    if (owners.includes("shared")) return { key, newKey: key, target: "common", reason: "common: shared-Code zeigt ihn" };
    return { key, newKey: key, target: "common", reason: owners.length > 1 ? `gemein: ${owners.join(" + ")}` : "common: gemeinsamer Wortschatz (M1 b) — Präfix common bleibt" };
  }
  if (owners.includes("shared")) return { key, newKey: key, target: "common", reason: `gemein: shared-Code zeigt ihn${owners.length > 1 ? ` + ${owners.filter((o) => o !== "shared").join(" + ")}` : ""}` };
  if (owners.length >= 2) return { key, newKey: key, target: "common", reason: `gemein: ${owners.join(" + ")}` };
  if (owners.length === 1) {
    const owner = owners[0];
    if (ownsPrefix(owner, namespaceOf(key), repo)) return { key, newKey: key, target: owner, reason: `ein Eigentümer: ${owner}` };
    const suffix = key.slice(namespaceOf(key).length + 1);
    return { key, newKey: `${owner}.${suffix}`, target: owner, reason: `ein Eigentümer: ${owner} (fremdes Präfix ${namespaceOf(key)})` };
  }
  if (tests.length) {
    const first = tests[0];
    if (tests.length === 1 && first !== "test" && ownsPrefix(first, namespaceOf(key), repo)) return { key, newKey: key, target: first, reason: `nur Tests rufen auf: ${first}` };
    return { key, newKey: key, target: "common", reason: `nur Tests rufen auf (${tests.join(", ")})` };
  }
  return { key, newKey: key, target: "dead", reason: "tot: kein Aufrufer" };
}

/**
 * Löst Kollisionen umbenannter Schlüssel: ist der Zielname schon durch einen
 * unverändert bleibenden Schlüssel oder eine frühere Umbenennung belegt, wandert das
 * alte Präfix als Mittelglied hinein (`<owner>.<alt>.<suffix>`); erst danach numerisch.
 * @param {Map<string, {key: string, newKey: string, target: string}>} plan
 * @returns {Array<{key: string, wanted: string, newKey: string}>} Kollisionen
 */
export function resolveCollisions(plan) {
  const taken = new Set();
  for (const p of plan.values()) if (p.key === p.newKey) taken.add(p.newKey);
  const collisions = [];
  for (const key of [...plan.keys()].sort()) {
    const p = plan.get(key);
    if (p.key === p.newKey || p.target === "dead") continue;
    const wanted = p.newKey;
    const ns = namespaceOf(key);
    const suffix = key.slice(ns.length + 1);
    if (taken.has(p.newKey)) {
      p.newKey = `${p.target}.${ns}.${suffix}`;
      let i = 2;
      while (taken.has(p.newKey)) p.newKey = `${p.target}.${ns}.${suffix}_${i++}`;
      p.reason += ` — Kollision mit ${wanted}`;
      collisions.push({ key, wanted, newKey: p.newKey });
    }
    taken.add(p.newKey);
  }
  return collisions;
}
