/** P112 T112.123: Fundstellen statt Summen. Der erste PR misst auch die Basis
 * mit denselben Regeln, damit die Startliste keine neuen Treffer freigibt. */
import ts from "typescript";
import { createHash } from "node:crypto";

export const START = "scripts/p112-start.json";
const printer = ts.createPrinter({ removeComments: true });
const setter = /^(?:inject[A-Z]|enable[A-Z]|set\w*(?:Deps|Defaults|Callback|Handler|Provider|Resolver|Factory|Sink)$)/;
const mutations = new Set(["set", "add", "delete", "clear", "push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill"]);
const port = /^(?:host|deps|ports|client|io|callback|on[A-Z]\w*)$/;

function member(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
}

function scan(file, source, hits) {
  const app = file.includes("/application/");
  const wiring = app || file.includes("/composition/") || file.endsWith("/index.ts");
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
        }
      }
    }
    if (!ts.isVariableStatement(statement)) continue;
    const target = statement.declarationList.flags & ts.NodeFlags.Const ? constants : globals;
    for (const decl of statement.declarationList.declarations) target.add(decl);
  }
  // Nur bei Modulvariablen binden. So bleibt ein gleichnamiger Parameter lokal.
  let checker;
  function moduleBinding(id, declarations) {
    if (!declarations.size || !ts.isIdentifier(id)) return false;
    checker ??= ts.createProgram([file], { noLib: true, noResolve: true }, {
      ...ts.createCompilerHost({}), getSourceFile: (name) => name === file ? sf : undefined,
    }).getTypeChecker();
    const decl = checker.getSymbolAtLocation(id)?.valueDeclaration;
    return declarations.has(decl) || (decl && ts.isBindingElement(decl) && declarations.has(decl.parent.parent));
  }
  function report(rule, node) {
    const owner = ts.findAncestor(node.parent, (p) =>
      (ts.isFunctionLike(p) || ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p)) && !!p.name);
    const text = printer.printNode(ts.EmitHint.Unspecified, node, sf);
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    const label = ts.isCallExpression(node) ? node.expression : node.name ?? node.left;
    hits.push([file, rule, owner?.name.getText(sf) ?? "-", label.getText(sf), digest].join(" "));
  }
  function visit(node) {
    if (app && globals.has(node)) report("Modulvariable", node);
    if (app && ts.isCallExpression(node)) {
      const callee = node.expression;
      if (member(callee) === "prepare") report("SQL", node);
      if ((member(callee) === "kill" && processes.has(callee.expression.getText(sf))) ||
        (ts.isIdentifier(callee) && signals.has(callee.text))) report("Prozess", node);
      if (mutations.has(member(callee)) && moduleBinding(callee.expression, constants)) report("Modulspeicher", node);
    }
    if ((ts.isFunctionDeclaration(node) || (ts.isVariableDeclaration(node) && node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)))) &&
      node.name && (wiring || /Deps$/.test(node.name.getText(sf))) && setter.test(node.name.getText(sf))) report("Setter", node);

    // T112.128: ein Feld mit `!` verspricht dem Compiler einen Wert, den erst jemand nachträgt.
    if (wiring && ts.isPropertyDeclaration(node) && node.exclamationToken) report("Nachfüllfeld", node);

    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
      const { left, right } = node;
      const key = member(left);
      const fn = ts.findAncestor(node, ts.isFunctionLike);
      const fromParameter = fn && ts.isIdentifier(right) && fn.parameters.some((p) => p.name.getText(sf) === right.text);
      if (app && key && moduleBinding(left.expression, constants)) report("Modulspeicher", node);
      const callback = fromParameter && /^(cb|callback|handler|listener|deps|host|port|client|api|io)$/i.test(right.text);
      if ((fromParameter && moduleBinding(left, globals)) || (wiring && key && !(fn && ts.isConstructorDeclaration(fn) &&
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

export function findings(tree) {
  const hits = [];
  for (const path of tree.paths) {
    if (!/^apps\/(hub|pwa)\/src\/(features|composition)\/.*\.tsx?$/.test(path)) continue;
    scan(path, tree.text(path), hits);
  }
  return hits.sort();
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
