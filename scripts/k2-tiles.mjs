#!/usr/bin/env node
/**
 * EPIC-P18 T18.6 (AC-P18-5): K2 with four tiles. Four dummy sessions at
 * 30 ev/s each, shown at once in the 2x2 workspace of a real Chromium
 * (2560x1440), frame lag = server emit -> row in that tile's DOM. Same
 * method as k2-frame-lag.mjs (wall clock both sides, warmup excluded),
 * four times the load in one page.
 *
 * Hub and token since EPIC-P112 T112.117: started like production
 * (scripts/messlauf-hub.mjs — `wireHub()`, own data dir, device token from
 * hubctl); the dummy's rate is its registration in the config. Sessions are
 * created and stopped over the HTTP API.
 *
 * Measured quantity — t0 moved, as in k2-frame-lag.mjs: the hub's own emit
 * stamp (`ts`, set before the journal write), read back from the stored
 * stream after the run — before it was an in-process subscriber firing after
 * that write. The new lag is longer by exactly the write; it does not shrink
 * under load. The evaluation is unchanged.
 *
 * EPIC-P128 T128.19: `K2_DESKS=3` opens that many screens (`/?desk=<n>`) in one browser, each with its own TILES sessions,
 * and counts the WebSockets every screen holds.
 *
 *   node scripts/k2-tiles.mjs [durationSeconds]
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startMesslaufHub } from "./messlauf-hub.mjs";

const PLAYWRIGHT_MODULE =
  process.env.ANCIENTVOID_PLAYWRIGHT_MODULE ??
  "/home/dev/.local/share/mise/installs/npm-playwright/latest/node_modules/playwright/index.mjs";
const CHROMIUM_PATH = process.env.ANCIENTVOID_CHROMIUM_PATH ?? "/usr/bin/chromium";
const { chromium } = await import(PLAYWRIGHT_MODULE);

const RATE = 30;
const TILES = Number(process.env.K2_TILES ?? 4);
const DESKS = Number(process.env.K2_DESKS ?? 1);
const DURATION_S = Number(process.argv[2] ?? 600);
const LAG_BUDGET_MS = 200;

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const hub = await startMesslaufHub({
  label: "k2-tiles",
  pwaDir: process.env.K2_PWA_DIR ?? join(repoRoot, "apps/pwa/dist"),
  adapters: [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: { eventsPerSecond: RATE, autoStopAfterEvents: 0, giantEvery: 0 } }],
});

let exitCode;
try {
  // SIGINT is ours (see k2-frame-lag.mjs).
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args: ["--no-sandbox", ...(process.env.K2_CHROMIUM_ARGS?.split(" ") ?? [])], handleSIGINT: false });
  hub.onStop(() => browser.close());
  const baseUrl = hub.origin;
  const { token } = hub;

  const ids = [];
  for (let i = 0; i < TILES * DESKS; i++) ids.push((await hub.createSession({ adapter: "dummy" })).id);
  console.log(`[k2-tiles] hub ${baseUrl}, ${DESKS} screen(s) x ${TILES} dummy sessions @ ${RATE} ev/s for ${DURATION_S}s`);

  const context = await browser.newContext({ viewport: { width: 2560, height: 1440 } });
  const perDesk = Array.from({ length: DESKS }, (_, d) => ids.slice(d * TILES, (d + 1) * TILES));
  await context.addInitScript(
    ([tok, desks]) => {
      localStorage.setItem("ancientvoid.token", tok);
      desks.forEach((ws, d) => localStorage.setItem(d === 0 ? "ancientvoid.workspace" : `ancientvoid.workspace.${d + 1}`, ws));
      localStorage.setItem("ancientvoid.filter", "debuggen"); // every event renders
    },
    [token, perDesk.map((own) => JSON.stringify({ layout: TILES === 1 ? "1" : TILES === 2 ? "2v" : TILES === 3 ? "1+2" : "2x2", slots: own.map((sessionId) => ({ sessionId })), focus: 0 }))],
  );
  const pages = [];
  for (const [d, own] of perDesk.entries()) {
    const page = await context.newPage();
    const sockets = new Set();
    page.on("websocket", (ws) => {
      sockets.add(ws);
      ws.on("close", () => sockets.delete(ws));
    });
    pages.push({ page, sockets });
    await page.goto(d === 0 ? `${baseUrl}/` : `${baseUrl}/?desk=${d + 1}`);
    for (let n = 1; n <= TILES; n++) await page.waitForSelector(`.tile[data-tile="${n}"] .tail-scroll`, { timeout: 15_000 });

    await page.evaluate((sessionIds) => {
      window.__renderedAt = {};
      document.querySelectorAll(".tile").forEach((tileEl) => {
        const id = sessionIds[Number(tileEl.dataset.tile) - 1];
        new MutationObserver((mutations) => {
          const now = Date.now();
          for (const m of mutations)
            for (const node of m.addedNodes)
              if (node.nodeType === 1 && node.dataset?.seq && !window.__renderedAt[`${id}:${node.dataset.seq}`]) window.__renderedAt[`${id}:${node.dataset.seq}`] = now;
        }).observe(tileEl.querySelector(".tail-scroll"), { childList: true, subtree: true });
      });
    }, own);
  }

  const measurementStart = Date.now();
  while (Date.now() - measurementStart < DURATION_S * 1000) {
    await new Promise((r) => setTimeout(r, 10_000));
    console.log(`[k2-tiles] elapsed ${Math.round((Date.now() - measurementStart) / 1000)}s / ${DURATION_S}s`);
  }
  for (const id of ids) await hub.api(`/api/sessions/${id}/stop`, { body: {} });
  console.log(`[k2-tiles] open WebSockets per screen: ${pages.map((p) => p.sockets.size).join(" / ")}`);
  await pages[0].page.waitForTimeout(500);
  const renderedAt = Object.assign({}, ...(await Promise.all(pages.map((p) => p.page.evaluate(() => window.__renderedAt)))));

  const emittedAt = new Map(); // `${id}:${seq}` -> ms; the hub's own emit stamp (`ts`)
  for (const id of ids) for (const e of await hub.allEvents(id)) emittedAt.set(`${id}:${e.seq}`, Date.parse(e.ts));

  const lags = [];
  const byMinute = new Map(); // minute since start -> lags
  const byTile = new Map(); // session id -> lags

  const perTile = new Map(ids.map((id) => [id, 0]));
  let warmup = 0;
  for (const [key, renderTime] of Object.entries(renderedAt)) {
    const emitTime = emittedAt.get(key);
    if (emitTime === undefined) continue;
    if (emitTime < measurementStart) {
      warmup++;
      continue;
    }
    lags.push(renderTime - emitTime);
    const tileKey = key.split(":")[0];
    if (!byTile.has(tileKey)) byTile.set(tileKey, []);
    byTile.get(tileKey).push(renderTime - emitTime);
    const minute = Math.floor((emitTime - measurementStart) / 60_000);
    if (!byMinute.has(minute)) byMinute.set(minute, []);
    byMinute.get(minute).push(renderTime - emitTime);
    const id = key.split(":")[0];
    perTile.set(id, perTile.get(id) + 1);
  }
  const emittedInWindow = [...emittedAt.values()].filter((t) => t >= measurementStart).length;
  lags.sort((a, b) => a - b);
  const n = lags.length;
  const at = (q) => (n ? lags[Math.min(n - 1, Math.floor(n * q))] : NaN);
  const over = lags.filter((l) => l > LAG_BUDGET_MS);
  console.log(`\n[k2-tiles] emitted in window: ${emittedInWindow}, rendered+matched: ${n}, warmup excluded: ${warmup}`);
  console.log(`[k2-tiles] per tile: ${[...perTile.values()].join(" / ")}`);
  console.log(`[k2-tiles] lag ms: min=${lags[0]} median=${at(0.5)} p95=${at(0.95)} p99=${at(0.99)} max=${lags[n - 1]}`);
  console.log(`[k2-tiles] over ${LAG_BUDGET_MS}ms: ${over.length} of ${n}`);
  for (const [i, id] of ids.entries()) {
    const xs = (byTile.get(id) ?? []).sort((x, y) => x - y);
    console.log(`[k2-tiles] tile ${i + 1}${i === 0 ? " (focus)" : ""}: median=${xs[Math.floor(xs.length / 2)]} p95=${xs[Math.floor(xs.length * 0.95)]} max=${xs[xs.length - 1]}`);
  }
  // Drift check: does the lag grow with the session's age?
  for (const [minute, xs] of [...byMinute].sort((x, y) => x[0] - y[0])) {
    xs.sort((x, y) => x - y);
    console.log(`[k2-tiles] minute ${minute}: median=${xs[Math.floor(xs.length / 2)]} p95=${xs[Math.floor(xs.length * 0.95)]} max=${xs[xs.length - 1]} over=${xs.filter((l) => l > LAG_BUDGET_MS).length}`);
  }

  console.log(over.length === 0 && n > 0 ? `\n[k2-tiles] PASS (AC-P18-5)` : `\n[k2-tiles] FAIL (AC-P18-5): ${over.length} over budget, ${n} matched`);
  exitCode = over.length === 0 && n > 0 ? 0 : 1;
} finally {
  await hub.stop();
}
process.exit(exitCode);
