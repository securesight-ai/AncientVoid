import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve } from "node:path";

/**
 * EPIC-P109 (AC-P109-1, AC-P109-5): das Demo-Bündel ist die echte App ohne Hub.
 * Kein Hub-Prozess: `dist-demo` liegt hinter einem statischen Server unter einem Unterpfad
 * (wie in Echoes, `/play/app/ancientvoid/`). Jede /api-Anfrage, die den Server erreicht, und
 * jeder fremde Ursprung ist ein Fehler — der Demo-Hub im Browser muss alles beantworten.
 */
const repoRoot = resolve(import.meta.dirname, "../..");
const dist = join(repoRoot, "apps/pwa/dist-demo");
const BASE = "/play/app/ancientvoid/";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

let server: Server;
let origin = "";
const outside: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(180_000);
  if (!existsSync(join(dist, "index.html"))) {
    execFileSync("npm", ["-w", "@ancientvoid/pwa", "run", "build:demo"], { cwd: repoRoot, stdio: "ignore" });
  }
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (!path.startsWith(BASE)) {
      outside.push(path);
      res.writeHead(404).end();
      return;
    }
    const rel = normalize(decodeURIComponent(path.slice(BASE.length)) || "index.html");
    const file = join(dist, rel);
    if (!file.startsWith(dist) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server?.close();
});

async function openDemo(page: Page, route: string) {
  const foreign: string[] = [];
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== origin && u.protocol.startsWith("http")) {
      foreign.push(u.href);
      return r.abort();
    }
    return r.continue();
  });
  await page.goto(`${origin}${BASE}${route}`);
  await expect(page.getByTestId("demo-banner")).toContainText("Demo · Simulation");
  return foreign;
}

test.describe("Demo-Bündel ohne Hub (EPIC-P109) @tablet @desktop", () => {
  test("Freigabe entscheiden und Session öffnen, ohne dass eine Anfrage das Bündel verlässt", async ({ page }) => {
    const foreign = await openDemo(page, "#/freigaben");
    const allow = page.getByRole("button", { name: /^(Allow|Erlauben|Freigeben|Zulassen)$/ });
    await expect(allow.first()).toBeVisible();
    const before = await allow.count();
    // Die Antwort entsteht im Browser (Demo-Hub) — es gibt kein Netzereignis, nur den neuen Zustand.
    await allow.first().click();
    await expect.poll(() => allow.count()).toBeLessThan(before);
    await expect(page.getByText(/^(approved|freigegeben|erlaubt)$/i).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("freigabe.png") });

    await page.goto(`${origin}${BASE}#/`);
    await page.getByText("Draft a migration plan for the config format").first().click();
    await expect(page).toHaveURL(/#\/sessions\//);

    expect(outside, "Anfragen am Server außerhalb des Bündels").toEqual([]);
    expect(foreign, "Anfragen an fremde Ursprünge").toEqual([]);
  });

  test("AC-P109-5: kein Service Worker, kein Token im localStorage, Streifen auf jeder Seite", async ({ page }) => {
    for (const route of ["#/", "#/status", "#/neu"]) {
      await openDemo(page, route);
      await page.unrouteAll();
    }
    expect(await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0)).toBe(0);
    expect(await page.evaluate(() => Object.keys(localStorage).every((k) => !k.includes("token")))).toBe(true);
    expect(await page.evaluate(() => fetch("https://example.invalid/api/sessions").then((r) => r.status))).toBe(501);
  });
});
