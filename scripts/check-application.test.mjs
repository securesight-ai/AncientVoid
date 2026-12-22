import { expect, it } from "vitest";
import { treeOf } from "./check-core-migration.mjs";
import { findings, heldFindings, problems, START } from "./check-application.mjs";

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

// T112.148 (Stufe F): N21 bis N25 lesen denselben Scanner.

const PRES = "apps/hub/src/features/demo/presentation/r.ts";
const PWA_PRES = "apps/pwa/src/features/vault/presentation/V.tsx";
const ofRule = (rule) => (hits) => hits.filter((h) => h.split(" ")[1] === rule);
const umgebung = ofRule("Umgebung");
const zustand = (hits) => hits.filter((h) => ["Klasse", "Modulvariable", "Modulspeicher"].includes(h.split(" ")[1]));
const umgehung = ofRule("Typumgehung");

it.each([
  ["export const home = () => process.env.HOME;", "export const home = (env: NodeJS.ProcessEnv) => env.HOME;"],
  ["const { PATH } = process.env;", "const { PATH } = config.env;"],
  ["export const x = () => process.env['HOME'];", "export const x = () => process.platform;"],
  ["export const x = () => globalThis.process.env.HOME;", "export const x = () => globalThis.settings.env;"],
  ['import { env } from "node:process";', 'import { platform } from "node:process";'],
  ['import p from "node:process"; export const x = () => p.env.HOME;', 'import p from "node:process"; export const x = () => p.platform;'],
])("Umgebung in application/: sperrt %s", (bad, good) => {
  expect(umgebung(scan(bad))).not.toHaveLength(0);
  expect(umgebung(scan(good))).toEqual([]);
});

it("Umgebung: domain und PWA zählen, composition, infrastructure und Hub-presentation nicht (dort N23)", () => {
  const read = "export const home = () => process.env.HOME ?? \"\";\n";
  expect(umgebung(scan(read, path.replace("application", "domain")))).toHaveLength(1);
  expect(umgebung(scan("export const base = () => import.meta.env.BASE_URL;\n", path.replace("hub", "pwa")))).toHaveLength(1);
  for (const file of ["apps/hub/src/composition/demo.ts", path.replace("application", "infrastructure"), PRES]) {
    expect(umgebung(scan(read, file)), file).toEqual([]);
  }
});

it.each([
  ["export class Service { constructor(io: Io) { this.io = io; } }", "export class Failure extends Error {}"],
  ["class Oops extends Problem {}", "class Oops extends ProblemError {}"],
  ["export class Service { constructor(io: Io) { this.io = io; } }", "export class Transport { constructor(app: FastifyInstance) { void app; } }"],
  ["const cache = class { run() {} };", "export function register() { const cache = { run() {} }; return cache; }"],
  ["let ready = false;", "export function register() { let ready = false; return () => ready; }"],
  ["const cache = new Map(); export function f() { cache.set(1, 2); }", "export function f(cache: Map<number, number>) { cache.set(1, 2); }"],
])("Zustand in Hub-presentation/: sperrt %s", (bad, good) => {
  expect(zustand(scan(bad, PRES))).not.toHaveLength(0);
  expect(zustand(scan(good, PRES))).toEqual([]);
});

it.each([
  ["apps/pwa/src/features/vault/presentation/V.tsx", "export const V = (p: P) => <div style={s as never} />;", "export const V = (p: P) => <div style={s} />;"],
  ["apps/pwa/src/features/vault/presentation/util.ts", "export const a = ctx as unknown as AudioLike;", "export const a = ctx as AudioLike;"],
  ["apps/pwa/src/features/vault/presentation/util.ts", "export const n = <never>x;", "export const n = x;"],
])("Typ-Umgehung an der PWA-Naht (%s): sperrt %s", (file, bad, good) => {
  expect(umgehung(scan(bad, file))).toHaveLength(1);
  expect(scan(good, file)).toEqual([]);
  // app/ ist eine Naht; application/ und infrastructure/ (Browser-Schnittstellen) zählen nicht.
  expect(umgehung(scan("export const a = ctx as unknown as AudioLike;", "apps/pwa/src/app/audio.ts")), "app/").toHaveLength(1);
  for (const layer of ["infrastructure/api.ts", "application/use.ts"]) {
    const other = `apps/pwa/src/features/vault/${layer}`;
    expect(umgehung(scan(bad, other)), other).toEqual([]);
  }
});

it("N23: I/O in Hub-presentation/ — Io-Port, fetch, app.inject, WebSocket, Umgebung; andere Namen zählen nicht", () => {
  const sig = (e) => { const [p, rule, , target] = e.split("\t"); return `${p.split("/").pop()} ${rule} ${target}`; };
  const io = (src) => heldFindings(treeOf({ [PRES]: src })).io.map(sig);
  expect(io('import type { SearchIo } from "../application/ports.ts";\nexport async function r(io: SearchIo) {\n  await fetch("https://x");\n  await app.inject({ method: "GET", url: "/a" });\n  return io.fetch("x");\n}\n'))
    .toEqual(["r.ts Io-Port SearchIo", "r.ts Selbstaufruf app.inject", "r.ts fetch fetch"]);
  expect(io('import type { SearchApi } from "../application/ports.ts";\nimport type { SearchIo } from "../application/api.ts";\nexport const open = () => new WebSocket("wss://x");\nexport const env = () => process.env.HOME;\n'))
    .toEqual(["r.ts Umgebung process.env", "r.ts WebSocket WebSocket"]);
  expect(io('import { get } from "../application/ports.ts";\nexport const viaPort = (io) => io.inject({ url: "/a" });\n')).toEqual([]);
});

it("N25: Client-Aufrufe in PWA-presentation/ zählen je Aufruf; application/ und infrastructure/ nicht", () => {
  const client = (files) => heldFindings(treeOf(files)).client.map((e) => e.split("\t").at(-1));
  const src = "export const V = () => {\n  const { api } = useVaultFrame();\n  const client = api.forHost(1);\n  api.load();\n  client.save(1);\n  void vaultFrame.api.remove(1);\n  void ports.api.ping();\n  void hooks.load();\n};\n";
  expect(client({ [PWA_PRES]: src }).sort()).toEqual(["api.forHost", "api.load", "client.save", "ports.api.ping", "vaultFrame.api.remove"]);
  expect(client({
    [PWA_PRES]: src,
    "apps/pwa/src/features/vault/infrastructure/api.ts": "export const run = (api: Api) => api.load();\n",
    "apps/pwa/src/features/vault/application/use.ts": "export const use = (api: Api) => api.load();\n",
  })).toHaveLength(5);
  // Ein Hook oder eine Prop ist kein Aufruf.
  expect(client({ [PWA_PRES]: "export const V = () => <X api={frame.api} onLoad={api.load} />;\n" })).toEqual([]);
});
