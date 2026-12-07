#!/usr/bin/env node
/**
 * EPIC-P109 T109.3: nimmt die Antworten des Demo-Hubs (T62.3-Seed, einzige Datenquelle) für den
 * Demo-Build der PWA auf. Playwright geht die Inventar-Seiten ab; jede /api-Antwort und jeder
 * Session-WebSocket-Frame landet normalisiert in
 * apps/pwa/src/features/demo/infrastructure/recording.json.
 *
 * Abbruch statt Teilergebnis (AC-P109-2): steht nach der Normalisierung noch ein Rechnerpfad,
 * Hostname, Nutzername oder Token in der Aufnahme, wird nichts geschrieben.
 *
 * `node scripts/demo-record.ts` — baut die PWA wie guide-shots in `dist-guide` und startet den Seed auf
 * einem freien Port in einem Wegwerf-Datenraum.
 */
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { findLeaks, normalizeText, type Recording, type RecordedResponse } from "../apps/pwa/src/features/demo/domain/recording.ts";

const repoRoot = resolve(import.meta.dirname, "..");
const out = join(repoRoot, "apps/pwa/src/features/demo/infrastructure/recording.json");

/** Inventar-Seiten (wie guide-shots) — T109.5 erweitert auf alle Inventar-Wege. */
const ROUTES = ["#/", "#/neu", "#/einstellungen", "#/freigaben", "#/status", "#/medien", "#/pc", "#/notizen", "#/teams", "#/automationen", "#/metriken"];

async function main() {
  const port = Number(process.env.DEMO_RECORD_PORT ?? 4567);
  if (!process.argv.includes("--no-build")) {
    execFileSync("npm", ["-w", "@ancientvoid/pwa", "run", "build", "--", "--outDir", "dist-guide", "--emptyOutDir"], { cwd: repoRoot, stdio: "inherit" });
  }
  const dataDir = mkdtempSync(join(tmpdir(), "ancientvoid-demo-record-"));
  const hub = spawn(process.execPath, ["scripts/demo-seed.ts", "--port", String(port), "--data", dataDir], { cwd: repoRoot, env: { ...process.env, CI: "false" }, stdio: ["ignore", "pipe", "pipe"] });
  let token = "";
  hub.stdout.on("data", (d) => { const hit = /avt_[A-Za-z0-9_-]+/.exec(String(d)); if (hit) token = hit[0]; });
  hub.stderr.on("data", () => undefined);
  const deadline = Date.now() + 30_000;
  while (!token && Date.now() < deadline) await new Promise((r) => setTimeout(r, 250));
  if (!token) { hub.kill("SIGTERM"); throw new Error("Demo-Hub nicht bereit (kein Token gesehen)"); }

  const origin = `http://127.0.0.1:${port}`;
  const secrets = { token, origin, wsOrigin: `ws://127.0.0.1:${port}`, dataDir, repoRoot, home: userInfo().homedir, hostname: hostname() };
  const responses = new Map<string, RecordedResponse>();
  const sockets: Record<string, string[]> = {};

  try {
    const executablePath = process.env.DEMO_RECORD_CHROMIUM;
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript((t) => { if (window.top === window) { localStorage.setItem("ancientvoid.token", t); localStorage.setItem("ancientvoid.typewriter", "0"); } }, token);
    page.on("response", async (res) => {
      const url = new URL(res.url());
      if (url.origin !== origin || !url.pathname.startsWith("/api/")) return;
      const req = res.request();
      const key = `${req.method()} ${url.pathname}${normalizeText(url.search, secrets)}`;
      if (responses.has(key)) return;
      try {
        const type = res.headers()["content-type"] ?? "";
        const buf = await res.body();
        const text = /json|text|javascript|xml/.test(type);
        responses.set(key, { method: req.method(), path: url.pathname, query: normalizeText(url.search, secrets), status: res.status(), type, body: text ? normalizeText(buf.toString("utf8"), secrets) : buf.toString("base64"), base64: !text });
      } catch { /* Antworten ohne Körper (204, Weiterleitung) */ }
    });
    page.on("websocket", (ws) => {
      const url = new URL(ws.url());
      const key = url.pathname;
      const frames = (sockets[key] ??= []);
      ws.on("framereceived", (f) => { if (typeof f.payload === "string" && frames.length < 400) frames.push(normalizeText(f.payload, secrets)); });
    });
    for (const route of ROUTES) { await page.goto(`${origin}/${route}`); await page.waitForTimeout(900); }
    const sessions = (await fetch(`${origin}/api/sessions`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json())) as { id: string }[];
    for (const s of sessions) { await page.goto(`${origin}/#/sessions/${s.id}`); await page.waitForTimeout(1500); }
    await browser.close();
  } finally {
    hub.kill("SIGTERM");
  }

  const recording: Recording = { version: 1, recordedAt: new Date().toISOString(), source: "scripts/demo-seed.ts (EPIC-P62 T62.3)", responses: [...responses.values()].sort((a, b) => `${a.method} ${a.path}${a.query}`.localeCompare(`${b.method} ${b.path}${b.query}`)), sockets };
  const leaks = findLeaks(JSON.stringify(recording), { ...secrets, user: userInfo().username });
  rmSync(dataDir, { recursive: true, force: true });
  if (leaks.length) {
    console.error(`demo-record: Abbruch — ${leaks.length} Fund(e) außerhalb der Demo-Allowlist, nichts geschrieben:`);
    for (const l of leaks.slice(0, 20)) console.error(`  ${l}`);
    process.exit(1);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(recording, null, 1)}\n`);
  console.log(`demo-record: ${recording.responses.length} Antworten, ${Object.keys(sockets).length} Socket-Strecken → ${out}`);
}

await main();
