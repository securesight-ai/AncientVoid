#!/usr/bin/env node
/**
 * EPIC-P112 T112.104: Codemod für die Aufrufstellen der PWA-Texte (AST, wiederaufführbar,
 * idempotent — ein zweiter Lauf ändert nichts).
 *
 * Je Datei unter apps/pwa/src und apps/pwa/test:
 *   - `t("k")` → `t<Eigentümer>("k")`, wenn der Schlüssel im Feature-Katalog liegt;
 *     gemeinsame Schlüssel (common) bleiben bei shared `t`. Umbenannte Schlüssel
 *     (Katalog-Umordnung) werden an Aufrufstellen, Tabellen und Typen ersetzt.
 *   - zur Laufzeit gebildete Schlüssel (`t(\`ns.x.${y}\`)`) → `t<Eigentümer>Dynamic`.
 *   - Tabellen mit Schlüssel-Literalen im eigenen Ordner bekommen den Schlüssel-Typ
 *     (`Record<K, string>` → `Record<K, <F>I18nKey>`), ihre dynamischen Aufrufe die strenge Funktion.
 *   - Importe: nicht mehr gebrauchte entfernen, fehlende ergänzen. Eine Datei, die nur
 *     `t` aus shared/i18n bezog und gemeinsame und eigene Texte braucht, importiert beides
 *     aus ihrem i18n.ts (der Generator reicht shared `t` dort durch). Bezüge über eine
 *     Fassade (features/session/session-deps.ts) bleiben, wie sie sind.
 *   - Was sich nicht syntaktisch entscheiden lässt (dynamische Schlüssel aus anderem Modul,
 *     Tabellen in domain/) bleibt unverändert und wird gemeldet.
 * Aufruf: node scripts/i18n-codemod.mjs [--check] [--rename scripts/i18n-catalog/rename.json] [--report datei.json]
 * --check: rot, wenn eine Datei sich ändern würde; schreibt nichts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import {
  COMMON_CATALOGS,
  CATALOG_DIR,
  FEATURE_CATALOG,
  PWA_SRC,
  PWA_TEST,
  REPO,
  SHARED_I18N,
  catalogEntries,
  dynName,
  fnName,
  importSpec,
  keyTypeName,
  listSourceFiles,
  ownerOfNamespace,
  readJson,
  scanFile,
  scanUsage,
} from "./i18n-ownership.mjs";

/** Lage je Schlüssel laut Katalog: "common" oder Eigentümer-Ordner. */
export function keyTargets(repo = REPO) {
  const targets = new Map();
  for (const name of COMMON_CATALOGS) for (const e of catalogEntries(readJson(join(repo, CATALOG_DIR, name)))) targets.set(e.key, "common");
  for (const e of catalogEntries(readJson(join(repo, CATALOG_DIR, FEATURE_CATALOG)))) {
    const owner = ownerOfNamespace(e.key.split(".")[0], repo);
    if (owner) targets.set(e.key, owner);
  }
  return targets;
}

function unwrap(n) {
  while (ts.isParenthesizedExpression(n) || ts.isAwaitExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n)) n = n.expression;
  return n;
}

/** Literal-Werte eines Objekt- oder Array-Literals; null, wenn nicht alles String-Literale sind. */
function literalValues(init) {
  const out = [];
  if (ts.isObjectLiteralExpression(init)) {
    for (const p of init.properties) {
      if (!ts.isPropertyAssignment(p) || !ts.isStringLiteralLike(p.initializer)) return null;
      out.push(p.initializer);
    }
    return out;
  }
  if (ts.isArrayLiteralExpression(init)) {
    for (const el of init.elements) {
      if (!ts.isStringLiteralLike(el)) return null;
      out.push(el);
    }
    return out;
  }
  return null;
}

/** Der `string`-Knoten in `Record<A, string>` (auch Readonly/Partial), `string[]`, `readonly string[]`, `Array<string>`. */
function stringNodeOfType(type) {
  const strip = (n) => (ts.isTypeReferenceNode(n) && ["Readonly", "Partial"].includes(n.typeName.getText()) && n.typeArguments?.length === 1 ? strip(n.typeArguments[0]) : n);
  const t = strip(type);
  if (ts.isTypeReferenceNode(t) && ["Record"].includes(t.typeName.getText()) && t.typeArguments?.length === 2) return strip(t.typeArguments[1]);
  if (ts.isTypeReferenceNode(t) && ["Array", "ReadonlyArray"].includes(t.typeName.getText()) && t.typeArguments?.length === 1) return t.typeArguments[0];
  if (ts.isArrayTypeNode(t)) return t.elementType;
  return null;
}

const isDomain = (rel) => /\/features\/[^/]+\/domain\//.test(rel);

/**
 * Bearbeitet eine Datei.
 * @param {string} rel Repo-relativer Pfad
 * @param {string} text Quelltext
 * @param {{repo: string, targets: Map<string,string>, rename: Map<string,string>, facades: Set<string>}} ctx
 * @returns {{ text: string, log: Array<{line: number, what: string, detail?: string}> }}
 */
export function codemodFile(rel, text, ctx) {
  const { repo, targets, rename, facades } = ctx;
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.ESNext, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const scan = scanFile(rel, sf, { facades, repo });
  const owner = scan.owner;
  const edits = [];
  const log = [];
  const touched = new Set();
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const edit = (start, end, replacement) => edits.push({ start, end, replacement });
  const editLiteral = (node, value) => {
    if (touched.has(node)) return;
    touched.add(node);
    edit(node.getStart(sf) + 1, node.getEnd() - 1, value);
  };
  const resolved = (k) => rename.get(k) ?? k;

  const tBindings = [];
  const featureBindings = [];
  for (const [local, b] of scan.bindings) {
    if (b.fn === "t") tBindings.push({ local, ...b });
    else featureBindings.push({ local, ...b });
  }
  const tLocal = tBindings[0]?.local ?? "t";
  const usesT = { count: scan.bareRefs.get(tLocal) ?? 0 };
  const needFeature = new Map(); // Eigentümer → Set(importierter Name)
  const needTypes = new Map(); // Eigentümer → Set(Typname)
  const retyped = new Map(); // Tabellenname → Eigentümer
  const wantFeature = (o, imported) => {
    if (!needFeature.has(o)) needFeature.set(o, new Set());
    needFeature.get(o).add(imported);
  };
  const wantType = (o) => {
    if (!needTypes.has(o)) needTypes.set(o, new Set());
    needTypes.get(o).add(keyTypeName(o));
  };

  /* ---- Tabellen mit Schlüssel-Literalen: Typ auf <F>I18nKey ---- */
  const i18nKeyImports = [];
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings) && st.moduleSpecifier?.text.endsWith("/shared/i18n/index.ts")) {
      for (const el of st.importClause.namedBindings.elements) if ((el.propertyName ?? el.name).text === "I18nKey") i18nKeyImports.push({ el, decl: st });
    }
  }
  const i18nKeyLocals = new Set(i18nKeyImports.map((x) => x.el.name.text));
  let i18nKeyUses = 0;
  (function count(n) {
    if (ts.isIdentifier(n) && i18nKeyLocals.has(n.text) && !ts.isImportSpecifier(n.parent)) i18nKeyUses++;
    ts.forEachChild(n, count);
  })(sf);
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || !d.initializer || !d.type) continue;
      const values = literalValues(unwrap(d.initializer));
      if (!values || values.length === 0) continue;
      const owners = new Set(values.map((v) => targets.get(resolved(v.text))));
      if (owners.size !== 1 || owners.has("common") || owners.has(undefined)) continue;
      const o = [...owners][0];
      if (isDomain(rel) || owner.kind === "other") {
        log.push({ line: lineOf(d), what: "Tabelle nicht typisierbar (domain/ oder außerhalb)", detail: `${d.name.text} → ${o}` });
        continue;
      }
      const refs = [];
      (function find(n) {
        if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && i18nKeyLocals.has(n.typeName.text)) refs.push(n.typeName);
        ts.forEachChild(n, find);
      })(d.type);
      if (refs.length > 0) {
        for (const r of refs) edit(r.getStart(sf), r.getEnd(), keyTypeName(o));
        i18nKeyUses -= refs.length;
      } else {
        const str = stringNodeOfType(d.type);
        if (!str || str.kind !== ts.SyntaxKind.StringKeyword) continue;
        edit(str.getStart(sf), str.getEnd(), keyTypeName(o));
      }
      wantType(o);
      retyped.set(d.name.text, o);
      log.push({ line: lineOf(d), what: "Tabelle typisiert", detail: `${d.name.text}: ${keyTypeName(o)}` });
    }
  }

  /* ---- Aufrufe ---- */
  const family = (head) => {
    const oldKeys = [...new Set([...rename.keys(), ...targets.keys()])].filter((k) => k.startsWith(head));
    if (oldKeys.length === 0) return { ok: false };
    const news = oldKeys.map((k) => resolved(k));
    const heads = new Set(news.map((nk, i) => nk.slice(0, nk.length - (oldKeys[i].length - head.length))));
    const tg = new Set(news.map((nk) => targets.get(nk)));
    return { ok: heads.size === 1 && tg.size === 1 && !tg.has(undefined), target: [...tg][0], newHead: [...heads][0] };
  };
  const identifiersIn = (node) => {
    const out = new Set();
    (function v(n) {
      if (ts.isIdentifier(n)) out.add(n.text);
      ts.forEachChild(n, v);
    })(node);
    return out;
  };
  const useCommon = (c) => {
    usesT.count++;
    if (c.binding.fn === "feature") edit(c.callee.getStart(sf), c.callee.getEnd(), tLocal);
  };
  const useFeature = (c, o, dyn) => {
    const imported = dyn ? dynName(o) : fnName(o);
    const hit = featureBindings.find((b) => b.owner === o && b.imported === imported);
    if (c.binding.fn === "t" || c.local !== (hit?.local ?? imported)) edit(c.callee.getStart(sf), c.callee.getEnd(), hit?.local ?? imported);
    if (!hit) wantFeature(o, imported);
  };
  const guardOwner = (c, target) => {
    if (owner.kind === "prod" && target !== "common" && target !== owner.owner) log.push({ line: c.line, what: "Aufruf außerhalb des Eigentümers", detail: String(target) });
  };
  for (const c of scan.calls) {
    // Übersprungene Aufrufe bleiben unverändert und brauchen weiter ihre Bindung (shared t).
    const keep = () => {
      if (c.binding.fn === "t") usesT.count++;
    };
    if (c.kind === "lit" || c.kind === "cond") {
      const pairs = c.keys.map((k, i) => ({ k, nk: resolved(k), target: targets.get(resolved(k)), node: c.nodes[i] }));
      const unknown = pairs.find((p) => !p.target);
      if (unknown) {
        log.push({ line: c.line, what: "Schlüssel unbekannt", detail: unknown.k });
        keep();
        continue;
      }
      if (new Set(pairs.map((p) => p.target)).size !== 1) {
        log.push({ line: c.line, what: "gemischte Eigentümer in einem Aufruf", detail: c.keys.join(", ") });
        keep();
        continue;
      }
      for (const p of pairs) if (p.nk !== p.k) editLiteral(p.node, p.nk);
      if (pairs[0].target === "common") useCommon(c);
      else useFeature(c, pairs[0].target, false);
      guardOwner(c, pairs[0].target);
    } else if (c.kind === "tpl") {
      const f = family(c.head);
      if (!f.ok) {
        log.push({ line: c.line, what: "Schlüsselfamilie nicht eindeutig", detail: c.head });
        keep();
        continue;
      }
      if (f.newHead !== c.head) edit(c.arg.head.getStart(sf) + 1, c.arg.head.getEnd() - 2, f.newHead);
      if (f.target === "common") useCommon(c);
      else useFeature(c, f.target, true);
      guardOwner(c, f.target);
    } else {
      // dynamisch: entschieden nur, wenn eine im selben Modul typisierte Tabelle den Schlüssel liefert
      const ids = c.arg ? identifiersIn(c.arg) : new Set();
      const owners = new Set([...retyped].filter(([name, o]) => ids.has(name) && (owner.kind !== "prod" || o === owner.owner)).map(([, o]) => o));
      if (owners.size === 1) useFeature(c, [...owners][0], false);
      else {
        keep();
        log.push({ line: c.line, what: c.binding.fn === "t" ? "dynamischer Schlüssel über shared t" : "dynamischer Schlüssel über Feature-Funktion", detail: c.arg?.getText(sf).replace(/\s+/g, " ").slice(0, 90) });
      }
    }
  }

  /* ---- umbenannte Schlüssel in Tabellen, Typen, Props ---- */
  for (const l of scan.literals) {
    if (touched.has(l.node) || !rename.has(l.text)) continue;
    if (l.node.parent && (ts.isImportDeclaration(l.node.parent) || ts.isExportDeclaration(l.node.parent))) continue;
    editLiteral(l.node, rename.get(l.text));
    log.push({ line: lineOf(l.node), what: "Schlüssel umbenannt", detail: `${l.text} → ${rename.get(l.text)}` });
  }

  /* ---- Importe ---- */
  const dropStatement = (node) => {
    const end = text.indexOf("\n", node.getEnd());
    edit(node.getStart(sf), end < 0 ? node.getEnd() : end + 1, "");
  };
  const nameOf = (el) => (el.isTypeOnly ? "type " : "") + (el.propertyName && el.propertyName.text !== el.name.text ? `${el.propertyName.text} as ${el.name.text}` : el.name.text);
  /** Setzt die Namen einer statischen Import-Deklaration (Stil der Datei: eine Zeile oder ein Name je Zeile). */
  const setImportNames = (decl, names, spec) => {
    if (names.length === 0) return dropStatement(decl);
    const multi = decl.getText(sf).includes("\n");
    const body = multi ? `{\n${names.map((n) => `  ${n},`).join("\n")}\n}` : `{ ${names.join(", ")} }`;
    edit(decl.getStart(sf), decl.moduleSpecifier.getStart(sf), `import ${decl.importClause.isTypeOnly ? "type " : ""}${body} from ` + (multi ? "" : ""));
    if (`"${spec}"` !== decl.moduleSpecifier.getText(sf)) edit(decl.moduleSpecifier.getStart(sf), decl.moduleSpecifier.getEnd(), `"${spec}"`);
  };
  /** Setzt die Namen in `const { a } = await import("…")`. */
  const setDynNames = (d, names, spec) => {
    const target = unwrap(d.initializer).arguments[0];
    if (names.length === 0) return dropStatement(d.parent.parent);
    edit(d.name.getStart(sf), d.name.getEnd(), `{ ${names.join(", ")} }`);
    if (`"${spec}"` !== target.getText(sf)) edit(target.getStart(sf), target.getEnd(), `"${spec}"`);
  };

  // shared t nicht mehr gebraucht: aus seinen Bindungen entfernen
  if (usesT.count === 0) {
    for (const b of tBindings) {
      if (b.dyn) setDynNames(b.dyn, b.dyn.name.elements.filter((el) => el !== b.el).map((el) => el.name.text), unwrap(b.dyn.initializer).arguments[0].text);
      else if (b.el) {
        const names = b.decl.importClause.namedBindings.elements.filter((el) => el !== b.el).map(nameOf);
        setImportNames(b.decl, names, b.decl.moduleSpecifier.text);
      }
    }
  }
  // I18nKey aus shared nicht mehr gebraucht
  if (i18nKeyUses === 0) {
    for (const { el, decl } of i18nKeyImports) setImportNames(decl, decl.importClause.namedBindings.elements.filter((x) => x !== el).map(nameOf), decl.moduleSpecifier.text);
  }

  const needed = new Map(); // Eigentümer → Namen (Funktionen + Typen)
  for (const [o, names] of needFeature) needed.set(o, new Set(names));
  for (const [o, types] of needTypes) {
    if (!needed.has(o)) needed.set(o, new Set());
    for (const ty of types) needed.get(o).add(`type ${ty}`);
  }
  // braucht die Datei shared t über eine Fassade oder gar nicht mehr, obwohl eigene Texte bleiben?
  const directT = tBindings.find((b) => b.via === "direct" && b.el);
  const ownModule = owner.kind === "prod" && owner.owner !== "shared" ? owner.owner : null;
  const needSharedT = usesT.count > 0;
  const folded = new Set();
  for (const [o, names] of needed) {
    const spec = importSpec(rel, o);
    const existing = featureBindings.filter((b) => b.owner === o && b.el && !folded.has(b.decl)).map((b) => b.decl);
    const decl = existing[0];
    if (decl) {
      const els = decl.importClause.namedBindings.elements;
      const namesNow = els.map(nameOf);
      for (const n of names) if (!namesNow.includes(n) && !namesNow.includes(n.replace(/^type /, ""))) namesNow.push(n);
      // Faltung: die Datei bezog `t` allein aus shared/i18n und braucht nun auch das i18n-Modul
      if (directT && directT.decl !== decl && needSharedT && o === ownModule) {
        const onlyT = directT.decl.importClause.namedBindings.elements.length === 1 && directT.el;
        if (onlyT) {
          folded.add(directT.decl);
          if (!namesNow.includes(tLocal)) namesNow.unshift(tLocal);
          dropStatement(directT.decl);
        }
      }
      if (o === ownModule && needSharedT && !directT && !tBindings.some((b) => b.via === "facade" || b.dyn) && !namesNow.includes(tLocal) && !folded.has(decl)) namesNow.unshift(tLocal);
      setImportNames(decl, namesNow, spec);
      continue;
    }
    // neue Importzeile(n) nach der letzten Import-Deklaration
    const add = [`import { ${[...names].join(", ")} } from "${spec}";`];
    if (o === ownModule && needSharedT && !directT && !tBindings.some((b) => b.via === "facade" || b.dyn)) {
      // Datei kannte shared t nicht: über das eigene i18n-Modul beziehen
      edits.pop();
      add[0] = `import { t, ${[...names].join(", ")} } from "${spec}";`;
    }
    const last = sf.statements.filter(ts.isImportDeclaration).pop();
    if (last) edit(last.getEnd(), last.getEnd(), `\n${add.join("\n")}`);
    else edit(0, 0, `${add.join("\n")}\n`);
  }
  // shared t nötig (z. B. Feature-Funktion ruft nun gemeinsamen Schlüssel), aber keine Bindung
  if (needSharedT && tBindings.length === 0 && ![...needed.keys()].includes(ownModule)) {
    const spec = relativeImport(rel, `${SHARED_I18N}/index.ts`);
    const last = sf.statements.filter(ts.isImportDeclaration).pop();
    const line = `import { t } from "${spec}";`;
    if (last) edit(last.getEnd(), last.getEnd(), `\n${line}`);
    else edit(0, 0, `${line}\n`);
  }

  /* ---- anwenden ---- */
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  for (const e of edits) out = out.slice(0, e.start) + e.replacement + out.slice(e.end);
  return { text: out, log };
}

function relativeImport(fromRel, target) {
  const parts = fromRel.split("/").slice(0, -1);
  const to = target.split("/").slice(0, -1);
  while (parts.length && to.length && parts[0] === to[0]) {
    parts.shift();
    to.shift();
  }
  const spec = [...parts.map(() => ".."), ...to].join("/");
  return spec.startsWith(".") ? spec : `./${spec}`;
}

function isPayload(rel) {
  return (
    rel.startsWith(`${SHARED_I18N}/de/`) ||
    rel.startsWith(`${SHARED_I18N}/en/`) ||
    rel === `${SHARED_I18N}/de.ts` ||
    rel === `${SHARED_I18N}/en.ts` ||
    /^apps\/pwa\/src\/features\/[^/]+\/i18n\.ts$/.test(rel) ||
    rel === `${PWA_SRC}/app/i18n.ts`
  );
}

/**
 * @param {{repo?: string, rename?: Map<string,string>, check?: boolean}} [opts]
 * @returns {{ changed: string[], logs: Array<{file: string, line: number, what: string, detail?: string}> }}
 */
export function applyCodemod({ repo = REPO, rename = new Map(), check = false } = {}) {
  const targets = keyTargets(repo);
  const { facades } = scanUsage({ repo });
  const ctx = { repo, targets, rename, facades };
  const changed = [];
  const logs = [];
  for (const root of [PWA_SRC, PWA_TEST]) {
    for (const file of listSourceFiles(join(repo, root))) {
      const rel = relative(repo, file).split("\\").join("/");
      if (isPayload(rel)) continue;
      const text = readFileSync(file, "utf8");
      let res; try { res = codemodFile(rel, text, ctx); } catch (e) { console.error("FILE", rel); throw e; }
      const { text: out, log } = res;
      for (const l of log) logs.push({ file: rel, ...l });
      if (out !== text) {
        changed.push(rel);
        if (!check) writeFileSync(file, out);
      }
    }
  }
  return { changed, logs };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const reportAt = args.indexOf("--report");
  const renameAt = args.indexOf("--rename");
  const rename = renameAt >= 0 ? new Map(Object.entries(JSON.parse(readFileSync(args[renameAt + 1], "utf8")))) : new Map();
  const result = applyCodemod({ check, rename });
  for (const c of result.changed) console.log(`  ${check ? "würde ändern" : "geändert"}: ${c}`);
  const notable = result.logs.filter((l) => !"Schlüssel umbenannt|Tabelle typisiert".includes(l.what));
  for (const l of notable) console.log(`  Hinweis ${l.file}:${l.line} — ${l.what}${l.detail ? ` (${l.detail})` : ""}`);
  console.log(`i18n-codemod: ${result.changed.length} Dateien ${check ? "würden sich ändern" : "geändert"}, ${result.logs.length} Einträge im Log`);
  if (reportAt >= 0 && args[reportAt + 1]) writeFileSync(args[reportAt + 1], JSON.stringify(result, null, 1) + "\n");
  if (check && result.changed.length) process.exit(1);
}
