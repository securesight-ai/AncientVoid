#!/usr/bin/env node
/**
 * K2 messlauf: 30 events/s sustained for 10 minutes, through a REAL browser
 * rendering the Dashboard -> SessionTail path, measuring frame lag (server
 * emit -> DOM row rendered) end to end. AC-P1-3 requires < 200ms.
 *
 * Not an in-process shortcut and not `scripts/loadtest.mjs` (which measures
 * hub-internal throughput, never touches the browser): this drives the
 * actual PWA in a real Chromium via Playwright, because K2's own wording
 * is "durch Dashboard + Tail" - the rendering pipeline is the point.
 *
 * Hub and token since EPIC-P112 T112.117: started like production
 * (scripts/messlauf-hub.mjs — `wireHub()`, own data dir, device token from hubctl);
 * the dummy's rate is its registration in the config. The session is created
 * and stopped over the HTTP API.
 *
 * Measured quantity — t0 moved: it is the hub's own emit stamp (`ts` on each
 * event, set by the hub before it writes the journal), read back from the
 * stored stream after the run. Before, t0 was Date.now() in an in-process
 * subscriber, which fired after the journal write — the old lag excluded that
 * write. The new lag is longer by exactly the write (append + persist); it
 * does not shrink under load. Wall clock on both sides, as before. Nothing
 * else in the evaluation changed.
 *
 * Prerequisite (not a repo dependency, not CI-run - see ADR-0002 for the
 * precedent of a local-only tool): Playwright + a system Chromium. Override
 * via env if your machine differs from the dev setup this was built on.
 *
 *   node scripts/k2-frame-lag.mjs [durationSeconds]
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startMesslaufHub } from "./messlauf-hub.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(here);
// Prefer the workspace Playwright; keep the old mise path as fallback for
// machines that still install it outside the repo (ADR-0002 local-only tool).
const PLAYWRIGHT_MODULE =
  process.env.ANCIENTVOID_PLAYWRIGHT_MODULE ??
  join(repoRoot, "node_modules/playwright/index.mjs");
const CHROMIUM_PATH = process.env.ANCIENTVOID_CHROMIUM_PATH ?? "/usr/bin/chromium";
const { chromium } = await import(PLAYWRIGHT_MODULE);

const RATE = 30;
const DURATION_S = Number(process.argv[2] ?? 600); // 10 minutes, per AC-P1-3 — real, not extrapolated (override via argv for a dry run).
const LAG_BUDGET_MS = 200;

const hub = await startMesslaufHub({
  label: "k2-messlauf",
  pwaDir: join(repoRoot, "apps/pwa/dist"),
  adapters: [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: { eventsPerSecond: RATE, autoStopAfterEvents: 0, giantEvery: 0 } }],
});

let exitCode = 1;
try {
  // SIGINT is ours: Playwright's own handler would end the process right after
  // closing the browser — before the hub is stopped and its data dir removed.
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args: ["--no-sandbox"], handleSIGINT: false });
  hub.onStop(() => browser.close());
  const baseUrl = hub.origin;
  const { token } = hub;
  console.log(`[k2] hub on ${baseUrl}, dummy @ ${RATE} ev/s for ${DURATION_S}s`);

  const record = await hub.createSession({ adapter: "dummy" });

  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Same login path as k2-tiles/k2-windows/messlauf-approve-latency: seed the
  // device token before first paint. The TokenGate button label is i18n
  // ("Verbinden"/"Connect"), so filling the form by German text broke on
  // English Chromium locales.
  await page.addInitScript(
    ([tok]) => {
      localStorage.setItem("ancientvoid.token", tok);
      localStorage.setItem("ancientvoid.filter", "debuggen"); // every event renders
    },
    [token],
  );
  await page.goto(`${baseUrl}/#/sessions/${encodeURIComponent(record.id)}`);
  await page.waitForSelector(".tail-scroll", { timeout: 15_000 });

  // Record client-side render timestamps (t1) via MutationObserver, using
  // Date.now() to match the server's emit timestamps (wall clock).
  await page.evaluate(() => {
    window.__renderedAt = {};
    const tail = document.querySelector(".tail-scroll");
    if (!tail) throw new Error("K2: .tail-scroll missing after navigation");
    const obs = new MutationObserver((mutations) => {
      const now = Date.now();
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1 && node.dataset && node.dataset.seq) {
            window.__renderedAt[node.dataset.seq] = now;
          }
        }
      }
    });
    obs.observe(tail, { childList: true, subtree: true });
    window.__k2Observer = obs;
  });

  // Measurement start: only AFTER the browser has fully connected and is
  // rendering live (page load + login + navigation + WS handshake are all
  // done by this point). Events emitted before this get an artificially
  // inflated "lag" once the WS replay-on-connect batch delivers them -
  // that's a one-time cold-start cost, not the steady-state rendering
  // latency K2 is actually about. Excluded explicitly, not silently.
  const measurementStart = Date.now();
  const t0 = measurementStart;
  console.log(`[k2] running for ${DURATION_S}s...`);
  while (Date.now() - t0 < DURATION_S * 1000) {
    await new Promise((r) => setTimeout(r, 10_000));
    console.log(`[k2] elapsed ${Math.round((Date.now() - t0) / 1000)}s / ${DURATION_S}s`);
  }

  await hub.api(`/api/sessions/${record.id}/stop`, { body: {} });
  await page.waitForTimeout(500);
  const renderedAt = await page.evaluate(() => window.__renderedAt);
  // Server-side emit timestamps (t0), keyed by seq — the hub's own stamp on
  // every stored event. Wall clock, comparable with the browser's Date.now().
  const emittedAt = new Map((await hub.allEvents(record.id)).map((e) => [e.seq, Date.parse(e.ts)]));

  const lags = [];
  let excludedWarmup = 0;
  for (const [seqStr, renderTime] of Object.entries(renderedAt)) {
    const seq = Number(seqStr);
    const emitTime = emittedAt.get(seq);
    if (emitTime === undefined) continue;
    if (emitTime < measurementStart) {
      excludedWarmup++;
      continue;
    }
    lags.push(renderTime - emitTime);
  }
  console.log(`[k2] excluded as pre-connect warmup: ${excludedWarmup}`);
  lags.sort((a, b) => a - b);
  const n = lags.length;
  const median = n ? lags[Math.floor(n / 2)] : NaN;
  const p95 = n ? lags[Math.min(n - 1, Math.floor(n * 0.95))] : NaN;
  const max = n ? lags[n - 1] : NaN;
  const min = n ? lags[0] : NaN;
  const over = lags.filter((l) => l > LAG_BUDGET_MS);

  console.log(`\n[k2] emitted seqs: ${emittedAt.size}, rendered+matched: ${n}`);
  console.log(`[k2] lag ms: min=${min} median=${median} p95=${p95} max=${max}`);
  console.log(`[k2] over ${LAG_BUDGET_MS}ms budget: ${over.length} of ${n}`);

  console.log(
    over.length === 0
      ? `\n[k2] PASS (AC-P1-3): all ${n} matched events rendered within ${LAG_BUDGET_MS}ms`
      : `\n[k2] FAIL (AC-P1-3): ${over.length} events exceeded ${LAG_BUDGET_MS}ms (worst: ${max}ms)`,
  );
  exitCode = over.length === 0 ? 0 : 1;
} finally {
  await hub.stop();
}
process.exit(exitCode);
