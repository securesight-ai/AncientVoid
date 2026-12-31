import { test } from "@playwright/test";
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
export const BASE = "/play/app/ancientvoid/";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

let server: Server;
let foreignHost: Server;
export let origin = "";
export let foreignOrigin = "";
export const outside: string[] = [];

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

export function installDemoServer() {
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
}
