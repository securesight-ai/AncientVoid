/** P112 T112.123: Fundstellen statt Summen. Der erste PR misst auch die Basis
 * mit denselben Regeln, damit die Startliste keine neuen Treffer freigibt.
 *
 * T112.148 (Stufe F) ergänzt die Regeln `Umgebung`, `Klasse` und `Typumgehung`
 * und hält zwei Bestände, die nur sinken dürfen: I/O in Hub-`presentation/`
 * (N23) und Client-Aufrufe in PWA-`presentation/` (N25). Beide zählt
 * `heldFindings`; `check-architektur.mjs` vergleicht sie mit der Merge-Basis. */
import ts from "typescript";
import { createHash } from "node:crypto";

export const START = "scripts/p112-start.json";
const printer = ts.createPrinter({ removeComments: true });
const setter = /^(?:inject[A-Z]|enable[A-Z]|set\w*(?:Deps|Defaults|Callback|Handler|Provider|Resolver|Factory|Sink)$)/;
const mutations = new Set(["set", "add", "delete", "clear", "push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill"]);
const port = /^(?:host|deps|ports|client|io|callback|on[A-Z]\w*)$/;
const FEATURE_LAYER = /^apps\/(hub|pwa)\/src\/features\/[^/]+\/(domain|application|presentation)\//;
const PWA_SEAM = /^apps\/pwa\/src\/(?:app\/|features\/[^/]+\/presentation\/)/;
const PWA_PRESENTATION = /^apps\/pwa\/src\/features\/[^/]+\/presentation\//;
const CLIENT = new Set(["api", "client", "http"]);
const cache = new WeakMap();

function member(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
}

/** `process.env`, `globalThis.process.env`, `import.meta.env` — oder derselbe Zugriff über einen Import von `node:process`. */
function envRead(node, processes) {
  if (member(node) !== "env") return false;
  const base = node.expression;
  if (ts.isIdentifier(base)) return processes.has(base.text);
  if (ts.isMetaProperty(base)) return base.keywordToken === ts.SyntaxKind.ImportKeyword;
  return ts.isPropertyAccessExpression(base) && base.name.text === "process" && ts.isIdentifier(base.expression) && /^(?:globalThis|global)$/.test(base.expression.text);
}

/** Fehlerklassen sind erlaubt wie bei N7: der eigene Name oder die Basis endet auf `Error`. */
function isErrorClass(cls) {
  if (/Error$/.test(cls.name?.text ?? "")) return true;
  const heritage = cls.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword);
  return !!heritage && heritage.types.some((t) => /Error$/.test(t.expression.getText()));
}

/** Ein Objekt, das den App-Rahmen im Konstruktor bekommt, ist Transport (Routen, Hooks, Sockets) — kein Dienst. */
function takesAppFrame(cls) {
  return cls.members.some((m) => ts.isConstructorDeclaration(m) && m.parameters.some((p) => /\bFastifyInstance\b/.test(p.type?.getText() ?? "")));
}

function isClientBase(node) {
  return !!node && ((ts.isIdentifier(node) && CLIENT.has(node.text)) || (ts.isPropertyAccessExpression(node) && CLIENT.has(node.name.text)));
}

function scan(file, source, hits, io, client, fetches) {
  const layer = FEATURE_LAYER.exec(file)?.[2];
  const app = file.includes("/application/");
  const wiring = app || file.includes("/composition/") || file.endsWith("/index.ts");
  const pure = app || layer === "domain";
  const hubPres = file.startsWith("apps/hub/src/") && layer === "presentation";
  const hubFeature = file.startsWith("apps/hub/src/") && layer !== undefined;
  // Die Regeln vor T112.148 gelten weiter nur unter features/ und composition/; aus app/ zählt nur N24.
  const core = /^apps\/(hub|pwa)\/src\/(?:features|composition)\//.test(file);
  const pwaSeam = PWA_SEAM.test(file);
  const stateful = app || hubPres;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const globals = new Set();
  const constants = new Set();
  const signals = new Set();
  const processes = new Set(["process"]);
  const imported = new Set();
  for (const statement of sf.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
      for (const binding of [clause, ...named]) if (binding?.name) imported.add(binding.name.text);
    }
    if (ts.isImportDeclaration(statement) && ["node:process", "process"].includes(statement.moduleSpecifier.text)) {
      const clause = statement.importClause;
      if (clause?.name) processes.add(clause.name.text);
      if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) processes.add(clause.namedBindings.name.text);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const spec of clause.namedBindings.elements) {
          if ((spec.propertyName ?? spec.name).text === "kill") signals.add(spec.name.text);
          if (pure && (spec.propertyName ?? spec.name).text === "env") report("Umgebung", spec);
        }
      }
    }
    // N23: ein Port mit Endung Io gehört Use Cases; wer ihn in presentation/ importiert, treibt selbst I/O.
    if (hubPres && ts.isImportDeclaration(statement) && /(?:^|\/)ports\.ts$/.test(statement.moduleSpecifier.text)) {
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const spec of bindings.elements) {
          const name = (spec.propertyName ?? spec.name).text;
          if (/Io$/.test(name)) io.add([file, "Io-Port", "-", name].join("\t"));
        }
      }
    }
    if (!ts.isVariableStatement(statement)) continue;
    const target = statement.declarationList.flags & ts.NodeFlags.Const ? constants : globals;
    for (const decl of statement.declarationList.declarations) target.add(decl);
  }
  // Nur bei Modulvariablen binden. So bleibt ein gleichnamiger Parameter lokal.
  let checker;
  // Ohne Bibliothek und ohne Auflösung: globale Namen haben kein Symbol, lokale ein Wert-Symbol.
  function typeChecker() {
    checker ??= ts.createProgram([file], { noLib: true, noResolve: true }, {
      ...ts.createCompilerHost({}), getSourceFile: (name) => name === file ? sf : undefined,
    }).getTypeChecker();
    return checker;
  }
  function moduleBinding(id, declarations) {
    if (!declarations.size || !ts.isIdentifier(id)) return false;
    const decl = typeChecker().getSymbolAtLocation(id)?.valueDeclaration;
    return declarations.has(decl) || (decl && ts.isBindingElement(decl) && declarations.has(decl.parent.parent));
  }

  /**
   * N26: `fetch` als Wert des globalen Objekts — Rückfall (`cfg.fetch ?? fetch`), Alias, Kurzform.
   * Nicht gemeint: der direkte Aufruf (N6, N23), ein Typ (`typeof fetch`, auch rechts von
   * `globalThis.`), ein Name, eine Eigenschaft (`cfg.fetch`) oder eine lokale Bindung
   * gleichen Namens — ein Import heißt `fetch`, löst das Programm hier aber nicht auf.
   */
  function globalFetch(node) {
    const p = node.parent;
    if (ts.isShorthandPropertyAssignment(p)) return true;
    if (ts.isCallExpression(p) && p.expression === node) return false;
    if (p.name === node || p.propertyName === node || ts.isTypeNode(p) || ts.isQualifiedName(p) || imported.has("fetch")) return false;
    return !typeChecker().getSymbolAtLocation(node)?.valueDeclaration;
  }
  function report(rule, node) {
    const owner = ts.findAncestor(node.parent, (p) =>
      (ts.isFunctionLike(p) || ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p)) && !!p.name);
    const text = printer.printNode(ts.EmitHint.Unspecified, node, sf);
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    // Bei einer Zusicherung sagt der Zieltyp mehr als der Ausdruck (`as never`, `as unknown`).
    const label = ts.isCallExpression(node) || ts.isAsExpression(node)
      ? node.type?.getText(sf) ?? node.expression.getText(sf)
      : (node.name ?? node.left ?? node).getText(sf);
    hits.push([file, rule, owner?.name.getText(sf) ?? "-", label, digest].join(" "));
  }
  /** Bestand mit Höchstwert: `Pfad⇥Regel⇥Funktion⇥Ziel`; Client-Aufrufe zählen einzeln, I/O je Fundstelle. */
  function hold(rule, node) {
    // Eigentümer ist die Funktion (auch der Pfeil hinter einer `const`), nicht die Zeile `const res = await …`.
    const owner = ts.findAncestor(node.parent, (p) => (ts.isFunctionLike(p) ||
      (ts.isVariableDeclaration(p) && p.initializer && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer)))) && !!p.name);
    const target = ts.isAwaitExpression(node) ? "await" : ts.isCallExpression(node) || ts.isNewExpression(node) ? node.expression.getText(sf) : node.getText(sf);
    const entry = [file, rule, owner?.name.getText(sf) ?? "-", target].join("\t");
    if (rule === "Client") client.push(entry);
    else if (rule === "fetch-Wert") fetches.add(entry);
    else io.add(entry);
  }
  function visit(node) {
    if (pure && envRead(node, processes)) report("Umgebung", node);
    // N26: Netz über einen Port — das globale `fetch` als Wert umgeht die Bindung in composition/.
    if (hubFeature && ts.isIdentifier(node) && node.text === "fetch" && globalFetch(node)) hold("fetch-Wert", node);
    // N22: Zustand und Klassen haben in presentation/ nichts verloren; Transport nimmt den App-Rahmen im Konstruktor.
    if (hubPres && (ts.isClassDeclaration(node) || ts.isClassExpression(node)) && !isErrorClass(node) && !takesAppFrame(node)) report("Klasse", node);
    // N24: `as never` und `as unknown` schalten den Compiler an der Naht aus.
    if (pwaSeam && (ts.isAsExpression(node) || node.kind === ts.SyntaxKind.TypeAssertionExpression) && /^(?:never|unknown)\b/.test(node.type.getText(sf).trim())) report("Typumgehung", node);
    if (hubPres) {
      if (envRead(node, processes)) hold("Umgebung", node);
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "WebSocket") hold("WebSocket", node);
    }
    // N25 (voller Sinn): Ablaufsteuerung — `await`, `.then(`, `.catch(` — gehört in einen Hook der application/.
    if (PWA_PRESENTATION.test(file) && (ts.isAwaitExpression(node) ||
      (ts.isCallExpression(node) && ["then", "catch"].includes(member(node.expression))))) hold("Client", node);
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (stateful && mutations.has(member(callee)) && moduleBinding(callee.expression, constants)) report("Modulspeicher", node);
      if (app && member(callee) === "prepare") report("SQL", node);
      if (app && ((member(callee) === "kill" && processes.has(callee.expression.getText(sf))) ||
        (ts.isIdentifier(callee) && signals.has(callee.text)))) report("Prozess", node);
      if (hubPres) {
        if (ts.isIdentifier(callee) && callee.text === "fetch") hold("fetch", node);
        // Selbstaufruf über app.inject umgeht die API des Features.
        if (member(callee) === "inject" && ts.isIdentifier(callee.expression) && callee.expression.text === "app") hold("Selbstaufruf", node);
      }
      // N25: presentation/ ruft den HTTP-Client selbst statt einen Hook der application/.
      if (pwaSeam && ts.isPropertyAccessExpression(callee) && isClientBase(callee.expression)) hold("Client", node);
    }
    if (stateful && globals.has(node)) report("Modulvariable", node);
    if ((ts.isFunctionDeclaration(node) || (ts.isVariableDeclaration(node) && node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)))) &&
      core && node.name && (wiring || /Deps$/.test(node.name.getText(sf))) && setter.test(node.name.getText(sf))) report("Setter", node);

    // T112.128: ein Feld mit `!` verspricht dem Compiler einen Wert, den erst jemand nachträgt.
    if (wiring && ts.isPropertyDeclaration(node) && node.exclamationToken) report("Nachfüllfeld", node);

    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
      const { left, right } = node;
      const key = member(left);
      const fn = ts.findAncestor(node, ts.isFunctionLike);
      const fromParameter = fn && ts.isIdentifier(right) && fn.parameters.some((p) => p.name.getText(sf) === right.text);
      if (stateful && key && moduleBinding(left.expression, constants)) report("Modulspeicher", node);
      const callback = fromParameter && /^(cb|callback|handler|listener|deps|host|port|client|api|io)$/i.test(right.text);
      if ((core && fromParameter && moduleBinding(left, globals)) || (wiring && key && !(fn && ts.isConstructorDeclaration(fn) &&
        left.expression.kind === ts.SyntaxKind.ThisKeyword) &&
        (callback || port.test(key) || ts.isArrowFunction(right) || ts.isFunctionExpression(right) ||
          // `rt.queries = new SessionQueries(…)`; eingebaute Klassen (Date, Map, AbortController) sind Daten.
          (ts.isNewExpression(right) && ts.isIdentifier(right.expression) && imported.has(right.expression.text))))) {
        report("Nachinjektion", node);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
}

/** Beide Listen je Arbeitsbaum nur einmal; `held` sind die Einträge mit Höchstwert (N23, N25). */
function scanned(tree) {
  let result = cache.get(tree);
  if (!result) {
    const hits = [];
    const io = new Set();
    const client = [];
    const fetches = new Set();
    for (const path of tree.paths) {
      if (!/^apps\/(?:hub\/src\/(?:features|composition)|pwa\/src\/(?:features|composition|app))\/.*\.tsx?$/.test(path)) continue;
      scan(path, tree.text(path), hits, io, client, fetches);
    }
    result = { hits: hits.sort(), held: { io: [...io].sort(), client: client.sort(), fetch: [...fetches].sort() } };
    cache.set(tree, result);
  }
  return result;
}

export function findings(tree) {
  return scanned(tree).hits;
}

/**
 * Bestände mit Höchstwert (N23, N25, N26), je Eintrag `Pfad⇥Regel⇥Funktion⇥Ziel`:
 * `io` sind die I/O-Fundstellen in Hub-`presentation/` (eine je Stelle),
 * `client` die Aufrufe des HTTP-Clients in PWA-`presentation/` (einer je Aufruf),
 * `fetch` das globale `fetch` als Wert in Hub-`application/`, `domain/` und `presentation/` (eine je Funktion).
 */
export function heldFindings(tree) {
  return scanned(tree).held;
}

// Gleiche Aufrufe in einer Funktion zählen einzeln.
function excess(entries, allowed) {
  const remaining = new Map();
  for (const entry of allowed) remaining.set(entry, (remaining.get(entry) ?? 0) + 1);
  return entries.filter((entry) => {
    if (!remaining.get(entry)) return true;
    remaining.set(entry, remaining.get(entry) - 1);
    return false;
  });
}

export function problems(tree, base) {
  const current = findings(tree);
  const list = tree.has(START) ? JSON.parse(tree.text(START)) : [];
  if (!Array.isArray(list) || !list.every((entry) => typeof entry === "string")) {
    return [START + ": Liste von Fundstellen erwartet"];
  }
  return [
    ...excess(current, list).map((id) => "nicht erfasst: " + id),
    ...excess(list, current).map((id) => "aus Startliste entfernen: " + id),
    ...excess(list, findings(base)).map((id) => "neu gegenüber Basis: " + id),
    ...(tree.has(START) && !list.length ? ["Leere Startliste löschen"] : []),
  ];
}
