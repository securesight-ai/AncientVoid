import { expect, it } from "vitest";
import { treeOf } from "./check-core-migration.mjs";
import { findings, problems, START } from "./check-application.mjs";

const path = "apps/hub/src/features/demo/application/run.ts";
const scan = (source, file = path) => findings(treeOf({ [file]: source }));

it.each([
  ["let io: Port;", "const io = makePort();"],
  ["export var state = 0;", "function local() { let state = 0; }"],
  ["db.prepare('SELECT 1');", "const sql = 'db.prepare()';"],
  ["db?.['prepare']?.('SELECT 1');", "/* db.prepare() */"],
  ["process.kill(pid, 0);", "worker.kill();"],
  ["process['kill'](pid);", "process.killable(pid);"],
  ["export function injectClient(c) {}", "function readClient(c) {}"],
  ["const setFooDeps = d => d;", "const setTitle = t => t;"],
  ["rt.host = host;", "class A { constructor(h) { this.host = h; } }"],
  ["runtime['onSave'] = callback;", "record.title = title;"],
  ["rt.start = () => uc.run();", "const rt = { start: () => uc.run() };"],
  ["class Kern { queries!: Queries; }", "class Kern { readonly queries: Queries; constructor(q) { this.queries = q; } }"],
  ['import { Queries } from "./q.ts"; rt.queries = new Queries(db);', "session.abort = new AbortController(); session.seen = new Set();"],
  ['import Queries from "./q.ts"; rt.queries = new Queries(db);', 'import { Queries } from "./q.ts"; const rt = { queries: new Queries(db) };'],
])("sperrt %s", (bad, good) => {
  expect(scan(bad)).not.toHaveLength(0);
  expect(scan(good)).toEqual([]);
});

it("erkennt umbenannte freie Setter über den Schreibzugriff", () => {
  expect(scan("let sink; function remember(x) { sink = x; }")).toHaveLength(2);
  expect(scan("let sink; function f(sink) { sink = 1; }")).toHaveLength(1);
});

it("prüft PWA und Hub, lässt SQL in infrastructure zu", () => {
  expect(scan("let client;", path.replace("hub", "pwa"))).toHaveLength(1);
  expect(scan("db.prepare(sql)", path.replace("application", "infrastructure"))).toEqual([]);
});

it("sperrt Austausch, doppelte und veraltete Einträge sowie neue Freigaben", () => {
  const a = "function a() { db.prepare(sql); }";
  const b = "function b() { db.prepare(sql); }";
  const base = treeOf({ [path]: a });
  function check(source, list) {
    return problems(treeOf({ [path]: source, ...(list && { [START]: JSON.stringify(list) }) }), base);
  }
  expect(check(a, scan(a))).toEqual([]);
  expect(check("// verschoben\n" + a, scan(a))).toEqual([]);
  expect(check(b, scan(b))).not.toEqual([]);
  expect(check(a + b, scan(a))).not.toEqual([]);
  expect(check(a + a, scan(a))).not.toEqual([]);
  expect(check("", scan(a))).not.toEqual([]);
  expect(check(a)).not.toEqual([]);
  expect(check("")).toEqual([]);
});

it("verwechselt Browserereignisse und Datenfelder nicht mit DI", () => {
  expect(scan("xhr.onload = () => done();", path.replace("application", "infrastructure"))).toEqual([]);
  expect(scan("slots.host = 'example';", path.replace("application", "domain"))).toEqual([]);
  expect(scan("let state; function commit(next) { state = next; }", "apps/pwa/src/app/windows.ts")).toEqual([]);
});

it("erfasst direkte Prozessimporte und einen umbenannten Callback", () => {
  expect(scan('import { kill as signal } from "node:process"; signal(pid);')).toHaveLength(1);
  expect(scan("function attach(rt, cb) { rt.notify = cb; }")).toHaveLength(1);
});

it("erfasst den Schreibzugriff auf konstante Modulspeicher, keine lokalen Maps", () => {
  expect(scan("const cache = new Map(); function f() { cache.set(1, 2); }")).toHaveLength(1);
  expect(scan("const cache = new Map(); function f(cache) { cache.set(1, 2); }")).toEqual([]);
});

it("unterscheidet identische Aufrufe in unterschiedlichen Pfeilfunktionen", () => {
  expect(scan("const a = () => db.prepare(sql)")).not.toEqual(scan("const b = () => db.prepare(sql)"));
});

it("akzeptiert weder leere noch ungültige Startlisten", () => {
  for (const list of ["[]", "null", "{}"]) {
    expect(problems(treeOf({ [START]: list }), treeOf({}))).not.toEqual([]);
  }
});
