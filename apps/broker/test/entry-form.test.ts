import { afterAll, beforeAll, expect, test } from "vitest";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer, get as httpGet, type Server } from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { handleEntry, type EntryOrigin } from "../src/entry-form.ts";
import { DEVICE_RULE_PORTS } from "../src/config.ts";

/**
 * EPIC-P124 T124.2 (AC-P124-3, AC-P124-4, AC-P124-7): the page of the entry origin. Here over plain HTTP
 * against the handler; mutual TLS is the server's bootstrap and is proven in the container test.
 */

let origin: EntryOrigin = { dir: "", entry: new URL("http://zugang.example"), hub: new URL("https://hub.example") };
const key = "fixture-key-4711";
let server: Server;
let port: number;
let toldPage = "";

async function call(method: "GET" | "POST", body?: Record<string, string>, headers: Record<string, string> = {}): Promise<{ status: number; text: string; headers: Record<string, string | string[] | undefined> }> {
  const res = await fetch(`http://127.0.0.1:${port}/`, {
    method,
    headers: { ...(method === "POST" ? { origin: origin.entry.origin, "content-type": "application/x-www-form-urlencoded" } : {}), ...headers },
    ...(body === undefined ? {} : { body: new URLSearchParams(body).toString() }),
  });
  return { status: res.status, text: await res.text(), headers: Object.fromEntries(res.headers) };
}
const proposal = (over: Record<string, string> = {}) => ({
  kind: "new", name: "github-api", secret: "GITHUB_TOKEN", target: "https://api.github.com", paths: "/repos\n/user", header: "authorization", template: "Bearer {secret}", check: "/zen", reason: "Issues und PRs lesen", origin: "agent", value: key, ...over,
});

beforeAll(async () => {
  origin.dir = await mkdtemp(join(tmpdir(), "av-entry-"));
  await mkdir(join(origin.dir, "mobile"));
  await writeFile(join(origin.dir, "rules.json"), JSON.stringify({ http: { dienst: { port: 17390, upstream: "http://127.0.0.1:19000", secret: "DIENST_KEY" } } }));
  await writeFile(join(origin.dir, "secrets.env"), "");
  server = createServer((req, res) => void handleEntry(req, res, origin));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  // Over plain HTTP here: the origin is whatever the server really answers as.
  origin = { ...origin, entry: new URL(`http://127.0.0.1:${port}`) };
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(origin.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test("the page shows the form for a new access and the open ones; only its own scripts run", async () => {
  const page = await call("GET");
  expect(page.status).toBe(200);
  for (const field of ["name", "secret", "target", "paths", "header", "template", "check", "value"]) expect(page.text, field).toContain(`name="${field}"`);
  expect(page.text).toContain("Offenen Zugang hinterlegen");
  // Erklärung vor dem Formular: woher der Wert kommt und wohin er geht.
  expect(page.text).toContain("Der Wert geht nur an diese Seite");
  expect(page.text).toContain("Den Wert bekommst du nur vom Dienst");
  expect(page.text).toContain("<option>DIENST_KEY</option>");
  const nonce = /script-src 'nonce-([A-Za-z0-9+/=]+)'/.exec(String(page.headers["content-security-policy"]))?.[1];
  expect(nonce, String(page.headers["content-security-policy"])).toBeTruthy();
  expect(page.text).toContain(`<script nonce="${nonce}">`);
  expect(page.headers["content-security-policy"]).toContain(`style-src 'nonce-${nonce}'`);
  expect(page.text).toContain(`<style nonce="${nonce}">`);
  expect(page.headers["content-security-policy"]).toContain(`frame-ancestors ${origin.hub.origin}`);
  expect(page.headers["content-security-policy"]).toContain("default-src 'none'");
  expect(page.headers["cache-control"]).toBe("no-store");
  // The proposal is read from the fragment and put into the page as values and text.
  expect(page.text).toContain('new URLSearchParams(location.hash.slice(1)).get("p")');
  expect(page.text).toContain('shown.textContent = text(p.reason).slice(0, 200)');
  expect(page.text).toContain('history.replaceState(null, "", location.pathname)');
});

test("the page offers the admin unlock, a wrong password is refused and admin actions need the unlock", async () => {
  const page = await call("GET");
  expect(page.status).toBe(200);
  expect(page.text).toContain("Admin-Stufe");
  expect(page.text).toContain('name="kind" value="unlock"');
  const wrong = await call("POST", { kind: "unlock", password: "falsch" });
  expect(wrong.status).toBe(401);
  expect(wrong.text).toContain("Passwort falsch");
  const admin = await call("POST", { kind: "admin-delete", name: "evo" });
  expect(admin.status).toBe(403);
});

test("another host or another path gets nothing", async () => {
  const wrongHost = await new Promise<number | undefined>((resolve, reject) => {
    httpGet(`http://127.0.0.1:${port}/`, { headers: { host: "boese.example" } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
  });
  expect(wrongHost).toBe(404);
  const elsewhere = await new Promise<number | undefined>((resolve, reject) => {
    httpGet(`http://127.0.0.1:${port}/elsewo`, { headers: { host: origin.entry.host } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
  });
  expect(elsewhere).toBe(404);
});

test("AC-P124-3: confirming creates the access and tells the window; the key is in no answer", async () => {
  const stored = await call("POST", proposal());
  toldPage = stored.text;
  expect(stored.status).toBe(201);
  expect(stored.text).toContain("Zugang „github-api“ ist angelegt. Du kannst das Fenster schließen.");
  expect(stored.text).toContain(`(function () { var w = window.opener && window.opener !== window ? window.opener : window.parent !== window ? window.parent : null; if (w) w.postMessage({"source":"av-entry","type":"access.stored","name":"github-api"}, "https://hub.example"); })();`);
  expect(stored.text).not.toContain(key);
  expect((await readdir(join(origin.dir, "mobile"))).sort()).toEqual(["GITHUB_TOKEN", "rule-github-api.json"]);
  const rule = JSON.parse(await (await import("node:fs/promises")).readFile(join(origin.dir, "mobile", "rule-github-api.json"), "utf8")) as { reason: string; rule: { port: number; paths: string[] } };
  expect(rule).toMatchObject({ reason: "Issues und PRs lesen", rule: { port: DEVICE_RULE_PORTS.first, paths: ["/repos", "/user"], upstream: expect.any(String) } });
  expect(JSON.stringify(rule)).not.toContain(key);
});

test("AC-P124-4: a name that is taken is refused with a reason; the form stays filled, the key does not", async () => {
  const refused = await call("POST", proposal({ name: "dienst", reason: "<script>alert(1)</script>" }));
  expect(refused.status).toBe(400);
  expect(refused.text).toContain("Eine Regel mit diesem Namen gibt es schon.");
  expect(refused.text).toContain("name=\"target\"");
  // Back as data for the form: markup of the reason never becomes markup of the page.
  expect(refused.text).toContain("\\u003cscript>alert(1)\\u003c/script>");
  expect(refused.text).not.toContain("<script>alert(1)");
  expect(refused.text).not.toContain(key);
  expect((await readdir(join(origin.dir, "mobile"))).sort()).toEqual(["GITHUB_TOKEN", "rule-github-api.json"]);
});

test("a proposal that fails the checks of rules.json names the field and writes nothing", async () => {
  const refused = await call("POST", proposal({ name: "offen", secret: "OFFEN_KEY", target: "http://entfernt.example.org" }));
  expect(refused.status).toBe(400);
  expect(refused.text).toContain("&quot;upstream&quot; ohne TLS ist nur auf diesem Rechner erlaubt");
  expect((await readdir(join(origin.dir, "mobile"))).sort()).toEqual(["GITHUB_TOKEN", "rule-github-api.json"]);
});

test("only a form posted from this origin is accepted", async () => {
  expect((await call("POST", proposal({ name: "fremd" }), { origin: "https://boese.example" })).status).toBe(403);
  expect((await call("POST", proposal({ name: "fremd" }), { "content-type": "text/plain" })).status).toBe(403);
  expect((await readdir(join(origin.dir, "mobile"))).sort()).toEqual(["GITHUB_TOKEN", "rule-github-api.json"]);
});

test("filling a missing value still works and tells the window", async () => {
  const filled = await call("POST", { kind: "fill", name: "DIENST_KEY", value: "fixture-dienst" });
  expect(filled.status).toBe(201);
  expect(filled.text).toContain('(function () { var w = window.opener && window.opener !== window ? window.opener : window.parent !== window ? window.parent : null; if (w) w.postMessage({"source":"av-entry","type":"access.stored","name":"DIENST_KEY"}, "https://hub.example"); })();');
  expect(filled.text).not.toContain("fixture-dienst");
  expect(filled.text).toContain("Gespeichert. Du kannst das Fenster schließen.");
  const again = await call("POST", { kind: "fill", name: "DIENST_KEY", value: "fixture-nochmal" });
  expect(again.status).toBe(400);
  const page = await call("GET");
  expect(page.text).toContain("Keine offenen Zugänge für eingerichtete Dienste.");
});

test("the message script never addresses the window itself: the opener first, the parent only when it differs, nothing otherwise", () => {
  // The page of AC-P124-3: its 201 answer, the only one that carries the message script.
  const script = [...toldPage.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).join("\n");
  expect(script).toContain("var w = window.opener && window.opener !== window ? window.opener : window.parent !== window ? window.parent : null; if (w) w.postMessage(");
  expect(script).not.toMatch(/(?:^|[^.\w])(?:window|parent|top|opener)\.postMessage\(/);
});
