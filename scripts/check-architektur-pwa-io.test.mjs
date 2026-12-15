/**
 * EPIC-P112 T112.118 — PWA-I/O der Messgrößen N6 und N19: „Bezeichner als Wert".
 *
 * Die Erkennung in check-architektur.mjs kommt ohne Parser aus. Dieser Test hält
 * ihre Treffer mit dem TypeScript-Parser gleich: je Fixture und über jede Datei
 * der PWA-Schichten application, domain und presentation.
 */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { readWorkTree } from "./check-core-migration.mjs";
import { pwaIoValueUses } from "./check-architektur.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

describe("PWA-I/O: Bezeichner als Wert (T112.118)", () => {
  const IO = ["fetch", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB"];
  const GLOBALS = ["globalThis", "window", "self"];
  const PATTERN = /(?<![.\w$])(fetch|WebSocket|EventSource|localStorage|sessionStorage|indexedDB)(?![\w$])/;

  /**
   * Der TypeScript-Parser als Orakel: ein I/O-Global außerhalb von Typ- und
   * Kommentarpositionen, das nicht Schlüssel, deklarierter Name, Import/Export-Name,
   * Label oder Eigenschaft eines anderen Objekts ist.
   */
  const parsedUses = (text, file) => {
    const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const typePosition = (id) => {
      for (let n = id; n; n = n.parent) {
        // GetAccessor/SetAccessor gelten im Parser als TypeElement, auch wenn sie einen Rumpf haben
        if (
          ts.isTypeNode(n) ||
          (ts.isTypeElement(n) && !ts.isGetAccessorDeclaration(n) && !ts.isSetAccessorDeclaration(n)) ||
          ts.isTypeParameterDeclaration(n) ||
          ts.isInterfaceDeclaration(n) ||
          ts.isTypeAliasDeclaration(n)
        ) {
          return true;
        }
        if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.isTypeOnly) return true;
        if ((ts.isImportSpecifier(n) || ts.isExportSpecifier(n)) && n.isTypeOnly) return true;
      }
      return false;
    };
    const declared = (p) =>
      ts.isVariableDeclaration(p) ||
      ts.isParameter(p) ||
      ts.isFunctionDeclaration(p) ||
      ts.isFunctionExpression(p) ||
      ts.isClassDeclaration(p) ||
      ts.isClassExpression(p) ||
      ts.isEnumDeclaration(p) ||
      ts.isEnumMember(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isGetAccessorDeclaration(p) ||
      ts.isSetAccessorDeclaration(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isPropertyAssignment(p) ||
      ts.isMethodSignature(p) ||
      ts.isPropertySignature(p) ||
      ts.isTypeAliasDeclaration(p) ||
      ts.isInterfaceDeclaration(p) ||
      ts.isTypeParameterDeclaration(p) ||
      ts.isBindingElement(p) ||
      ts.isJsxAttribute(p) ||
      ts.isModuleDeclaration(p);
    const binding = (p) =>
      ts.isImportEqualsDeclaration(p) ||
      ts.isImportSpecifier(p) ||
      ts.isImportClause(p) ||
      ts.isNamespaceImport(p) ||
      ts.isNamespaceExport(p) ||
      ts.isNamespaceExportDeclaration(p) ||
      ts.isExportSpecifier(p);
    /** Label einer Anweisung und sein Name bei break/continue. */
    const label = (id) =>
      (ts.isLabeledStatement(id.parent) && id.parent.label === id) ||
      ((ts.isBreakStatement(id.parent) || ts.isContinueStatement(id.parent)) && id.parent.label === id);
    /** @type {number[]} */
    const out = [];
    const visit = (node) => {
      if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
      if (ts.isIdentifier(node) && IO.includes(node.text) && !typePosition(node)) {
        const p = node.parent;
        const otherObject = ts.isPropertyAccessExpression(p) && p.name === node && !(ts.isIdentifier(p.expression) && GLOBALS.includes(p.expression.text));
        const name = (p.name === node || (ts.isBindingElement(p) && p.propertyName === node)) && (declared(p) || ts.isBindingElement(p));
        if (!name && !binding(p) && !otherObject && !label(node)) out.push(node.getStart(sf));
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return out.sort((a, b) => a - b);
  };

  const uses = (text, tsx = false) => pwaIoValueUses(text, tsx).sort((a, b) => a - b);

  /** Jeder Fall: links die Erwartung, dazu dieselben Stellen wie der Parser. */
  const cases = [
    { name: "Schlüssel im Objektliteral (der Fall session/domain/turns.ts)", text: 'const LABELS = {\n  read: ["Lesen", "Lese"],\n  fetch: ["Abruf", "Abrufe"],\n};\nexport default LABELS;\n', count: 0 },
    { name: "Zeichenkette, Template-Text und RegExp-Literal", text: 'type StepKind = "read" | "fetch" | "other";\nconst RULES = [[/^(webfetch|fetch|web_fetch)$/i, "fetch", "Ruft ab"]];\nconst text = `kein localStorage, ${"WebSocket"} und indexedDB`;\nexport { RULES, text };\nexport type { StepKind };\n', count: 0 },
    { name: "Kommentar und JSX-Text", text: '// localStorage bleibt draußen\n/* indexedDB auch */\nexport const C = () => (\n  <p>\n    kein localStorage, kein fetch\n  </p>\n);\n', tsx: true, count: 0 },
    { name: "Typpositionen: Annotation, as, satisfies, generisch, import type", text: 'import type { WebSocket } from "./ws.ts";\nlet source: EventSource | null = null;\ntype Client = { fetch: typeof window.fetch };\nconst ref = useRef<WebSocket | null>(null);\nconst ws = source as unknown as WebSocket;\nconst port = { open: () => source } satisfies { open: () => EventSource | null };\nexport default [ref, ws, port];\n', count: 0 },
    { name: "Typannotation an Parametern, Rückgabe, Property und Parameter-Property", text: 'class Client {\n  private store: Storage;\n  constructor(private ws: WebSocket) {\n    this.store = localStorage;\n  }\n  open(url: string): EventSource | null {\n    return null;\n  }\n}\nexport const connect = (sessionStorage: unknown, x?: WebSocket): void => {};\nexport { Client };\n', count: 1 },
    { name: "deklarierte Namen: Variable, Funktion, Parameter, Methode, Property, Import", text: 'import { fetch } from "./infrastructure/api.ts";\nfunction connect(fetch: string) {}\nconst localStorage = "x";\nclass Client {\n  sessionStorage = 1;\n  indexedDB() {\n    return 1;\n  }\n  get fetch() {\n    return 2;\n  }\n}\nconst listeners = events.map((WebSocket) => 1);\nexport { Client, connect, localStorage, listeners };\n', count: 0 },
    { name: "Aufruf, Member und typeof", text: 'export const a = () => fetch("/x");\nexport const b = WebSocket.OPEN;\nexport const c = typeof EventSource !== "undefined";\n', count: 3 },
    { name: "globales Objekt: globalThis.fetch, window.localStorage, self.sessionStorage", text: 'const a = globalThis.fetch;\nconst b = window.localStorage.getItem("k");\nconst c = self.sessionStorage;\nexport { a, b, c };\n', count: 3 },
    { name: "Eigenschaft eines anderen Objekts zählt nicht", text: 'const a = client.fetch;\nconst b = props.localStorage;\nconst c = session?.WebSocket;\nexport { a, b, c };\n', count: 0 },
    { name: "Zuweisung, Übergabe, Kurzform, Spread", text: 'const a = sessionStorage;\nconst b = wrap(localStorage);\nconst c = { fetch };\nconst d = [...indexedDB];\nexport { a, b, c, d };\n', count: 4 },
    { name: "Template-Ausdruck ist Code", text: 'const key = (id: string) => `note:${id}`;\nexport const load = () => `${fetch("/a")}`;\nexport { key };\n', count: 1 },
    { name: "Ternär und case sind Werte", text: 'const a = ok ? fetch : wrap;\nswitch (kind) {\n  case WebSocket:\n    break;\n  default:\n    break;\n}\nexport { a };\n', count: 2 },
    { name: "der echte Fall overview/application/useOverview.ts", text: 'export function useOverview() {\n  const [x, setX] = useState(() => sessionStorage.getItem("ancientvoid.overviewFilter") ?? "all");\n  return x;\n}\n', count: 1 },
    { name: "der echte Fall settings/presentation/LanguageSettings.tsx (vom Punkt vor localStorage übersehen)", text: 'export function isDev() {\n  return globalThis.localStorage?.getItem("ancientvoid.i18n-dev") === "1";\n}\n', count: 1 },
    { name: "der echte Fall media/presentation/PlayerTab.tsx: Typposition daneben, Wertnutzung zählt", text: 'export function useEvents(url: string) {\n  let source: EventSource | null = null;\n  if (typeof EventSource === "undefined") return source;\n  source = new EventSource(url);\n  return source;\n}\n', count: 2 },
    { name: "der echte Fall terminal/presentation/use-terminal-connection.ts: Member", text: 'export function send(ws: unknown, data: string) {\n  if (ws && ws.readyState === WebSocket.OPEN) ws.send(data);\n}\n', count: 1 },
    { name: "JSX: Text nicht, Attribut und Ausdruck schon", text: 'export const C = ({ onSave }: { onSave: () => void }) => (\n  <div onClick={() => sessionStorage.setItem("k", "v")} title="localStorage">\n    kein localStorage\n    {items.map((i) => (\n      <li key={i} data-x={fetch}>\n        {localStorage.getItem(i)}\n      </li>\n    ))}\n  </div>\n);\n', tsx: true, count: 3 },
    { name: "Objektmethode und Pfeil mit Rückgabetyp", text: 'const client = {\n  fetch() {\n    return 1;\n  },\n  async load(): Promise<void> {\n    await fetch("/x");\n  },\n};\nconst open = (url: string): EventSource | null => new EventSource(url);\nexport { client, open };\n', count: 2 },
    { name: "JSX: selbstschließend und schließend, danach folgt Code", text: 'const x = <A b={a} />;\nlocalStorage.setItem("k", "v");\nconst y = (<A />);\nconst z = (\n  <B>\n    <C c={1} />\n    text\n  </B>\n);\nsessionStorage.setItem("k", "v");\nexport { x, y, z };\n', tsx: true, count: 2 },
    { name: "JSX: Vergleich davor, generisches Element, Vergleich im Attribut", text: 'export const C = ({ a }: { a: number }) => (a < 1 ? <List<number> items={items} /> : <B>{a > 2 ? localStorage : sessionStorage}</B>);\n', tsx: true, count: 2 },
    { name: "JSX: Vergleich im Pfeil, Attribut mit Element, Namensraum", text: 'export const C = () => (\n  <A onClick={() => setX((n) => (n > 1 ? n : 0))} b={<B c={localStorage.getItem("k")} />} x:y="1">\n    {items.map((i) => (\n      <li key={i} data-x={fetch}>\n        {fetch}\n      </li>\n    ))}\n  </A>\n);\n', tsx: true, count: 3 },
    { name: "JSX: schließendes Tag beendet die Kinder, Fragment, Zeichenkette mit </", text: 'const s = "</div>";\nconst t = "<br/>";\nexport const C = () => (\n  <>\n    <A>a > b</A>\n    <B />\n  </>\n);\nlocalStorage.setItem("k", "v");\nexport { C, s, t };\n', tsx: true, count: 1 },
    { name: "Destrukturierung: Namen sind Bindungen, Standardwerte Werte", text: 'const { fetch, a = localStorage, b: WebSocket } = obj;\nexport function read({ sessionStorage }: unknown, [indexedDB] = arr) {\n  return 1;\n}\n', count: 1 },
    { name: "Annotation hinter dem Muster und in der Signatur", text: 'const { a }: { a: WebSocket } = obj;\nconst [b]: [EventSource] = arr;\nexport function read({ sessionStorage }: unknown, [indexedDB]: EventSource[] = arr) {\n  return [a, b, sessionStorage, indexedDB];\n}\n', count: 2 },
    { name: "Erbe einer Klasse ist Typposition", text: 'class A extends Base<WebSocket> implements Store<localStorage>, Peek {\n  m(): WebSocket | null {\n    return null;\n  }\n}\nclass B extends WebSocket {}\nexport { A, B };\n', count: 0 },
    { name: "Enumeration: Name zählt nicht, Wert schon", text: 'enum E {\n  WebSocket,\n  A = localStorage,\n}\nexport { E };\n', count: 1 },
    { name: "declare, Index-Signatur, berechneter Methodenname, Rest-Parameter", text: 'declare const x: WebSocket;\nclass A {\n  private readonly [k: string]: EventSource;\n  static [Symbol.iterator](...ws: WebSocket[]): void {}\n}\nexport { A, x };\n', count: 0 },
    { name: "nur .ts: Typparameter und alte Typbehauptung", text: 'const a = <T,>(x: T): T => x;\nconst b = <WebSocket>ws;\nconst c = <WebSocket>(<unknown>ws);\nexport { a, b, c };\n', count: 0 },
    { name: "Label und sein Name bei break/continue", text: 'fetch: for (const x of xs) {\n  if (x) break fetch;\n  if (!x) continue fetch;\n}\n', count: 0 },
    { name: "Import- und Export-Namen sind Bindungen", text: 'import WebSocket from "ws";\nimport { fetch as laden } from "./x";\nexport { WebSocket as WS, laden };\nexport as namespace sessionStorage;\n', count: 0 },
    { name: "Template mit Objektliteral und verschachteltem Template", text: 'const a = `x ${ { b: localStorage.getItem("k") }.b } y`;\nconst b = `a${`c${sessionStorage.getItem("k")}d`}e`;\nexport { a, b };\n', count: 2 },
    { name: "Ternär mit Objektliteral in einer Deklaration", text: 'const a = cond ? { fetch: 1 } : { fetch };\nexport { a };\n', count: 1 },
    { name: "Funktion mit Namen, Generator, this-Parameter", text: 'function g(this: WebSocket) {\n  return localStorage;\n}\nfunction* h(a?: EventSource) {}\nexport { g, h };\n', count: 1 },
  ];

  it.each(cases)("$name", ({ text, tsx, count }) => {
    expect(uses(text, tsx)).toHaveLength(count);
    expect(uses(text, tsx)).toEqual(parsedUses(text, tsx ? "Fall.tsx" : "Fall.ts"));
  });

  it("über jede Datei der PWA-Schichten application, domain und presentation: dieselben Stellen wie der TypeScript-Parser", () => {
    const tree = readWorkTree(REPO);
    /** @type {string[]} */
    const different = [];
    let files = 0;
    for (const p of tree.paths) {
      if (!/^apps\/pwa\/src\/features\/[^/]+\/(application|domain|presentation)\//.test(p)) continue;
      if (!/\.[cm]?[jt]sx?$/.test(p) || /\.d\.ts$/.test(p) || /\.test\./.test(p)) continue;
      files += 1;
      const mine = uses(tree.text(p), p.endsWith(".tsx"));
      const parsed = parsedUses(tree.text(p), p);
      if (mine.join(",") !== parsed.join(",")) different.push(`${p}: meine ${mine.join(",")} | Parser ${parsed.join(",")}`);
    }
    expect(files).toBeGreaterThan(100);
    expect(different).toEqual([]);
  });

  it("die alte Regex allein auf der maskierten Quelle traf den Schlüssel und übersah globalThis.localStorage", () => {
    const key = 'const LABELS = {\n  fetch: ["Abruf", "Abrufe"],\n};\n';
    const member = 'export const V = () => globalThis.localStorage?.getItem("k");\n';
    expect(PATTERN.test(key)).toBe(true);
    expect(uses(key)).toEqual([]);
    expect(PATTERN.test(member)).toBe(false);
    expect(uses(member)).toHaveLength(1);
  });
});

