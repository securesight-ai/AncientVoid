#!/usr/bin/env node
/**
 * K8 load test: 20 parallel dummy sessions à 30 events/s.
 * Runs the hub the way production starts it — `wireHub()` over scripts/messlauf-hub.mjs, own data
 * dir, device token from hubctl — and drives it over the HTTP API like the PWA and hubctl do.
 * Asserts:
 *  - no events lost (the hub's own `events_appended` counter against the stored stream; seq without gaps),
 *  - memory stays sane,
 *  - throughput achieved.
 *
 * Measured quantity since EPIC-P112 T112.117 (before: a hub assembled in this script, database in
 * memory, no HTTP): the number of events is the hub's counter at the end of the window, read from
 * GET /api/metrics, against the stored stream read back over the API — before it was an in-process
 * subscriber against `manager.tail`. Per session the bar is the same (≥ 90 % of the window, and
 * additionally no seq gap); `ev/s` ends with the window instead of after the check. RSS now covers
 * the whole production stack, not a partial hub. The dummy's rate is its registration in the config.
 *
 *   node scripts/loadtest.mjs [--sessions 20] [--rate 30] [--seconds 10]
 */
import { evaluateLoad } from "./loadtest-result.mjs";
import { startMesslaufHub } from "./messlauf-hub.mjs";

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const SESSIONS = flag("sessions", 20);
const RATE = flag("rate", 30);
const SECONDS = flag("seconds", 10);

const hub = await startMesslaufHub({
  label: "loadtest",
  adapters: [{ id: "dummy", module: "@ancientvoid/adapter-dummy", config: { eventsPerSecond: RATE } }],
});
let verdict;
try {
  console.log(`K8 loadtest: ${SESSIONS} sessions × ${RATE} ev/s × ${SECONDS}s`);

  const t0 = performance.now();
  const ids = [];
  for (let i = 0; i < SESSIONS; i++) ids.push((await hub.createSession({ adapter: "dummy" })).id);
  console.log(`created ${ids.length} sessions in ${(performance.now() - t0).toFixed(0)} ms`);

  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  // What the hub appended so far — its own counter, not a subscriber of this script.
  const liveTotal = (await hub.api("/api/metrics")).body.counters.events_appended;
  const elapsed = (performance.now() - t0) / 1000;

  const expectedPerSession = Math.floor(RATE * SECONDS * 0.9); // 10% scheduling tolerance
  let persistedTotal = 0;
  const measured = [];
  for (const id of ids) {
    const events = await hub.allEvents(id);
    const persisted = events.length;
    persistedTotal += persisted;
    // Seqs start at 1 and never skip: a gap is a lost event.
    const gaps = events.filter((e, i) => e.seq !== i + 1).length;
    measured.push({ persisted, gaps });
    if (persisted < expectedPerSession || gaps > 0) {
      console.error(`  ✗ ${id.slice(0, 8)}: persisted=${persisted} expected≥${expectedPerSession} gaps=${gaps}`);
    }
  }
  verdict = evaluateLoad(measured, { expected: expectedPerSession, stored: persistedTotal, appended: liveTotal });

  console.log(
    `done: ${liveTotal} events in ${elapsed.toFixed(1)}s → ${(liveTotal / elapsed).toFixed(0)} ev/s aggregate, rss=${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`,
  );
} finally {
  await hub.stop();
}

if (!verdict.pass) {
  console.error(`K8 FAILED: ${verdict.reasons.join("; ")}`);
  process.exit(1);
}
console.log("K8 PASSED: no session lost events");
process.exit(0);
