import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
let foreignHost: Server;
let origin = "";
let foreignOrigin = "";
const outside: string[] = [];

/** Elternseite wie Echoes: bettet die Demo ein und sammelt jede Nachricht aus dem Rahmen. */
const hostPage = (demo: string) => `<!doctype html><meta charset="utf-8"><iframe id="f" src="${demo}" style="width:1200px;height:760px;border:0"></iframe>
<script>window.msgs=[];addEventListener("message",(e)=>{if(e.source===document.getElementById("f").contentWindow)window.msgs.push({origin:e.origin,data:e.data})});</script>`;

/**
 * Jeder Worker führt beforeAll aus. Bauten mehrere gleichzeitig, überschrieben sie dist-demo, während
 * ein anderer schon daraus auslieferte (wackelnde Tests). Darum baut je Lauf genau ein Worker; der Lauf
 * ist am gemeinsamen Elternprozess (Playwright-Runner) erkennbar, die Sperre ist ein atomares mkdir.
 */
async function buildOncePerRun(): Promise<void> {
  const lock = join(tmpdir(), `av-demo-build-${process.ppid}`);
  const done = join(lock, "done");
  let owner = false;
  try {
    mkdirSync(lock);
    owner = true;
  } catch {
    // ein anderer Worker baut schon
  }
  if (owner) {
    execFileSync("npm", ["-w", "@ancientvoid/pwa", "run", "build:demo"], { cwd: repoRoot, stdio: "ignore" });
    writeFileSync(done, "ok");
    return;
  }
  const t0 = Date.now();
  while (!existsSync(done)) {
    if (Date.now() - t0 > 170_000) throw new Error("build:demo eines anderen Workers wurde nicht fertig");
    await new Promise((r) => setTimeout(r, 250));
  }
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  // Immer frisch bauen: ein liegengebliebenes dist-demo prüft sonst einen alten Stand (schon passiert).
  // DEMO_REUSE=1 nutzt ein vorhandenes Bündel — nur für schnelle lokale Wiederholungen.
  if (process.env.DEMO_REUSE !== "1" || !existsSync(join(dist, "index.html"))) await buildOncePerRun();
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (path === "/play/tour-host.html") {
      res.writeHead(200, { "content-type": "text/html" }).end(hostPage(`${BASE}#/`));
      return;
    }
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
  // Fremder Ursprung (anderer Port): bettet dieselbe Demo ein, darf aber nichts hören.
  foreignHost = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" }).end(hostPage(`${origin}${BASE}#/`));
  });
  await new Promise<void>((r) => foreignHost.listen(0, "127.0.0.1", r));
  foreignOrigin = `http://127.0.0.1:${(foreignHost.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server?.close();
  foreignHost?.close();
});

type Msg = { origin: string; data: { source: string; v: number; type: string; route?: string; name?: string; version?: string } };
const messages = (page: Page) => page.evaluate(() => (window as unknown as { msgs: unknown[] }).msgs) as Promise<Msg[]>;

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

    if (test.info().project.name === "desktop") {
      // Statusleiste liest denselben Demo-Zustand (Takt 3 s) — kein aufgezeichneter Zähler.
      await page.locator(".nyx-button").click();
      await expect(page.getByText(/^1 (Freigabe|approval) (offen|open)$/i)).toBeVisible({ timeout: 8_000 });
      await page.keyboard.press("Escape");
    }

    await page.goto(`${origin}${BASE}#/`);
    await page.getByText("Draft a migration plan for the config format").first().click();
    await expect(page).toHaveURL(/#\/sessions\//);

    expect(outside, "Anfragen am Server außerhalb des Bündels").toEqual([]);
    expect(foreign, "Anfragen an fremde Ursprünge").toEqual([]);
  });

  test("T109.9 G34/G63: Ersatz-Banner und alle Freigaben sind separat erreichbar", async ({ page }) => {
    const foreign = await openDemo(page, "#/");
    const yourTurn = page.getByRole("region", { name: "Du bist dran" });
    const fallback = page.getByRole("button", { name: /^2 (Freigaben warten auf dich|approvals are waiting(?: waiting for you)?)$/i });
    const title = "Draft a migration plan for the config format";
    const scenario = `${origin}${BASE}?demo=awaiting-approval#/`;

    await expect(fallback).toBeVisible();
    await expect(yourTurn).toHaveCount(0);

    await page.goto(scenario);
    await expect(yourTurn.getByText(title)).toBeVisible();
    await expect(fallback).toHaveCount(0);
    await page.reload();
    await expect(yourTurn.getByText(title)).toBeVisible();
    await yourTurn.getByRole("button", { name: /alle zeigen|show all/i }).click();
    await expect(page).toHaveURL(/[?]demo=awaiting-approval#\/freigaben$/);
    const approval = page.locator(".approval-card").filter({ hasText: "docs/config-migration.md" });
    await expect(approval.getByRole("button", { name: /^(Allow|Erlauben)$/ })).toBeVisible();
    await page.reload();
    await expect(approval).toBeVisible();

    expect(outside, "Anfragen am Server außerhalb des Bündels").toEqual([]);
    expect(foreign, "Anfragen an fremde Ursprünge").toEqual([]);
  });

  test("T109.8 Session-Entscheidung bleibt erreichbar und aktualisiert die Freigaben", async ({ page }) => {
    const mobile = test.info().project.name === "mobile";
    if (mobile) await page.setViewportSize({ width: 412, height: 860 });
    const foreign = await openDemo(page, "?demo=awaiting-approval#/freigaben");
    const queue = page.locator(".approval-group-heading").first();
    await expect(queue).toContainText("(2)");
    await page.evaluate(() => { location.hash = "#/sessions/3985d6cd-f64f-4661-9471-ae9d38ad7a53"; });
    const approval = page.locator(".session-approvals .approval-card").filter({ hasText: "docs/config-migration.md" });
    const allow = approval.getByRole("button", { name: /^(Allow|Erlauben)$/ });
    await expect(allow).toBeVisible();
    if (mobile) {
      await expect(allow).toBeInViewport({ ratio: 1 });
      const banner = page.getByTestId("demo-banner");
      await expect(banner).toBeInViewport();
      await expect.poll(async () => {
        const action = await allow.boundingBox();
        const bar = await banner.boundingBox();
        const dock = await page.locator(".session-live .dock-stack").boundingBox();
        return dock && bar && dock.y + dock.height <= bar.y && action && action.y >= 0 && action.y + action.height <= bar.y;
      }).toBe(true);
      await page.screenshot({ scale: "css", path: test.info().outputPath("session-entscheidung.png") });
    }
    await allow.click();
    await expect(allow).toHaveCount(0);
    await page.evaluate(() => { location.hash = "#/freigaben"; });
    await expect(queue).toContainText("(1)");
    expect(outside).toEqual([]);
    expect(foreign).toEqual([]);
  });

  test("T109.9 S38: die Session zeigt Layas Einschätzung und öffnet die Demo-Regeln", async ({ page }) => {
    const foreign = await openDemo(page, "?demo=awaiting-approval#/sessions/3985d6cd-f64f-4661-9471-ae9d38ad7a53");
    const approval = page.locator(".session-approvals .approval-card").filter({ hasText: "docs/config-migration.md" });
    const rules = approval.locator("summary").filter({ hasText: /^(Regeln|rules)$/i });
    const note = approval.locator("details").getByText("ändert eine Datei", { exact: true });

    await expect(approval.getByText(/^Laya:/)).toBeVisible();
    await expect(rules).toBeVisible();
    await expect(note).toBeHidden();
    await rules.click();
    await expect(note).toBeVisible();
    await rules.click();
    await expect(note).toBeHidden();
    await page.reload();
    await expect(approval.getByText(/^Laya:/)).toBeVisible();
    await expect(note).toBeHidden();
    await rules.click();
    await expect(note).toBeVisible();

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

  test("T109.6: Tour-Signal an die Elternseite gleichen Ursprungs — Start, Routen, Ereignis, navigate", async ({ page }) => {
    await page.goto(`${origin}/play/tour-host.html`);
    const frame = page.frameLocator("#f");
    await expect(frame.getByTestId("demo-banner")).toBeVisible();
    await expect.poll(async () => (await messages(page)).map((m) => m.data.type)).toContain("ready");
    // Echoes schickt die Demo auf eine Route …
    await page.evaluate(() => (document.getElementById("f") as HTMLIFrameElement).contentWindow!.postMessage({ source: "echoes-tour", v: 1, type: "navigate", route: "#/freigaben" }, location.origin));
    await expect.poll(async () => (await messages(page)).some((m) => m.data.type === "route" && m.data.route === "#/freigaben")).toBe(true);
    // … und erfährt, dass dort entschieden wurde.
    await frame.getByRole("button", { name: /^(Allow|Erlauben|Freigeben|Zulassen)$/ }).first().click();
    await expect.poll(async () => (await messages(page)).some((m) => m.data.type === "event" && m.data.name === "approval.decided")).toBe(true);
    // Session öffnen: am PC setzt die App die Route per pushState/replaceState (kein hashchange).
    await page.evaluate(() => (document.getElementById("f") as HTMLIFrameElement).contentWindow!.postMessage({ source: "echoes-tour", v: 1, type: "navigate", route: "#/" }, location.origin));
    await frame.getByText("Draft a migration plan for the config format").first().click();
    await expect.poll(async () => (await messages(page)).some((m) => m.data.type === "route" && m.data.route === "#/sessions/:id")).toBe(true);
    const all = await messages(page);
    expect(all.every((m) => m.origin === origin && m.data.source === "ancientvoid-demo" && m.data.v === 1)).toBe(true);
    // Nur Routen-Muster, nie IDs oder Inhalte.
    expect(JSON.stringify(all)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  test("T109.4: Swarm-Gate beantworten und Fabric fortsetzen melden Ereignisse; der Nachweis-Blocker bleibt", async ({ page }) => {
    await page.goto(`${origin}/play/tour-host.html`);
    const frame = page.frameLocator("#f");
    const go = (route: string) => page.evaluate((r) => (document.getElementById("f") as HTMLIFrameElement).contentWindow!.postMessage({ source: "echoes-tour", v: 1, type: "navigate", route: r }, location.origin), route);
    const hasEvent = async (name: string) => (await messages(page)).some((m) => m.data.type === "event" && m.data.name === name);
    await expect(frame.getByTestId("demo-banner")).toBeVisible();
    await expect.poll(async () => (await messages(page)).map((m) => m.data.type)).toContain("ready");

    // M02: Plan als DAG, ein Worker fragt nach — der Mensch entscheidet.
    await go("#/swarms");
    await frame.getByTestId("swarm-row").filter({ hasText: "Telemetry repair" }).click();
    await expect(frame.getByTestId("swarm-task-card")).toHaveCount(3);
    await expect(frame.getByTestId("swarm-gate")).toBeVisible();
    await frame.getByTestId("swarm-gate").getByRole("button", { name: "Retry with the fix" }).click();
    await expect.poll(() => hasEvent("swarm.gate.answered")).toBe(true);
    await expect(frame.getByTestId("swarm-gate")).toHaveCount(0);

    // M03: Fortsetzen hebt die Pause auf, der Abschluss bleibt am fehlgeschlagenen Nachweis hängen.
    await go("#/fabric");
    await frame.getByTestId("fabric-project-telemetry-repair").click();
    await expect(frame.getByTestId("fabric-evidence")).toContainText("1");
    await frame.getByRole("button", { name: /^(Resume|Fortsetzen)$/ }).click();
    await expect.poll(() => hasEvent("fabric.resumed")).toBe(true);
    await expect(frame.getByTestId("fabric-blockers")).toContainText("[evidence]");
    await expect(frame.getByTestId("fabric-blockers")).not.toContainText("[paused]");

    expect(outside, "Anfragen am Server außerhalb des Bündels").toEqual([]);
  });

  test("T109.4: neue Session, Nachricht und Notiz laufen nur im Demo-Zustand und melden Ereignisse", async ({ page }) => {
    await page.goto(`${origin}/play/tour-host.html`);
    const frame = page.frameLocator("#f");
    await expect(frame.getByTestId("demo-banner")).toBeVisible();
    await expect.poll(async () => (await messages(page)).map((m) => m.data.type)).toContain("ready");
    const hasEvent = async (name: string) => (await messages(page)).some((m) => m.data.type === "event" && m.data.name === name);
    // Die Demo-Hub-Fetch-Weiche beantwortet die Schreibanfragen im Browser — kein Hub nötig.
    const result = await page.evaluate(async () => {
      const w = (document.getElementById("f") as HTMLIFrameElement).contentWindow!;
      const post = (path: string, body: unknown) => w.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
      const created = await post("/api/sessions", { project: "/demo/data/demo-website", prompt: "Demo-Session aus der Tour" });
      const id = (created.body as { id: string }).id;
      const steered = await post(`/api/sessions/${id}/steer`, { text: "Weiter so." });
      const noted = await post(`/api/sessions/${id}/reviews`, {
        basis: { baseRef: "main", scope: { kind: "uncommitted" } },
        anchor: { path: "src/demo.ts", side: "new", startLine: 1, endLine: 3, excerpt: "demo" },
        text: "Bitte hier nachschauen.",
      });
      const list = await w.fetch("/api/sessions").then((r) => r.json() as Promise<{ id: string }[]>);
      return { created, steered, noted, inList: list.some((s) => s.id === id) };
    });
    expect(result.created.status).toBe(201);
    expect(result.steered.body).toEqual({ ok: true });
    expect(result.noted.status).toBe(201);
    expect(result.inList).toBe(true);
    await expect.poll(() => hasEvent("session.created")).toBe(true);
    await expect.poll(() => hasEvent("message.sent")).toBe(true);
    await expect.poll(() => hasEvent("review.noted")).toBe(true);
    expect(outside, "Anfragen am Server außerhalb des Bündels").toEqual([]);
  });

  test("AC-P109-4: eine fremde Elternseite hört kein Tour-Signal und kann nicht navigieren", async ({ page }) => {
    await page.goto(`${foreignOrigin}/`);
    const frame = page.frameLocator("#f");
    await expect(frame.getByTestId("demo-banner")).toBeVisible();
    await page.evaluate(() => (document.getElementById("f") as HTMLIFrameElement).contentWindow!.postMessage({ source: "echoes-tour", v: 1, type: "navigate", route: "#/freigaben" }, "*"));
    await page.waitForTimeout(1_500);
    expect(await messages(page)).toEqual([]);
    const child = page.frames().find((f) => f !== page.mainFrame());
    expect(child?.url()).not.toContain("#/freigaben");
  });
});

test("Entwurfsvergleich direkt im Demo-Banner @desktop", async ({ page }) => {
  const foreign = await openDemo(page, "#/");
  await page.getByTestId("demo-banner").getByRole("link", { name: "Entwürfe" }).click();
  await page.getByTestId("mk-mode-compare").click({ timeout: 8000 });
  await expect(page.getByTestId("mk-iframe")).toHaveCount(2);
  await expect(page.frameLocator('[data-testid="mk-iframe"]').first().getByRole("button", { name: "Sessions", exact: true })).toBeVisible();
  expect(foreign).toEqual([]);
});
