#!/usr/bin/env node
// EPIC-P104 (ADR-0147): fixture daemon for the bridge integration test — the
// v2-IPC surface with state in a JSON file (AV_TEST_CLIAMP_STATE). Missing
// state file = daemon unreachable; `--daemon` recreates it unless a sibling
// file daemonFails exists (second restart must stay visible, AC-P104-1).
// BUG-0437 (Issue #1594): with AV_TEST_CLIAMP_PROTO=3 the same daemon speaks
// protocol 3 as cliamp 3.1.0 does (docs/upgrading-ipc-v3.md in bjarneo/cliamp):
// the state in groups, a result without the job envelope, an error as JSON on
// stderr with exit 1, no --wait, the topics state/player/queue/settings/job.
// BUG-0438 (Issue #1595): with AV_TEST_CLIAMP_DAEMON_MELDUNG `--daemon` answers like the real cliamp
// when a daemon of another version holds the socket: the message on stderr, exit 1.
import { existsSync, readFileSync, writeSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const STATE = process.env.AV_TEST_CLIAMP_STATE ?? join(process.env.TMPDIR ?? "/tmp", `cliamp-fake-${process.ppid}.json`);
const argv = process.argv.slice(2);
const PROTOKOLL_3 = process.env.AV_TEST_CLIAMP_PROTO === "3";
const DEFAULT_CAPS = ["play", "pause", "stop", "next", "prev", "seek", "speed", "volume", "device", "queue.list"];
/** The fixture's v2 operation → its name in protocol 3 (cliamp's method map). */
const METHODE_3 = { play: "player.play", pause: "player.pause", stop: "player.stop", toggle: "player.toggle", next: "player.next", prev: "player.prev", seek: "player.seek", speed: "player.speed", volume: "player.volume", device: "device.list", "queue.list": "queue.list" };
const THEMEN_3 = ["state", "player", "queue", "settings", "job"];
const UMBENANNT_3 = { "runtime.state": "state", "runtime.playback": "player", "runtime.playlist": "queue", "runtime.settings": "settings", "runtime.job": "job" };

function state() {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return null;
  }
}

function titel3(t) {
  return { path: t.path ?? "", title: t.title, index: 0 };
}

/** The state of protocol 3, after ipc/types.go — one group each for player, track, queue and settings. */
function zustand3(s) {
  const current = s.queue?.[0];
  return {
    revision: 1,
    player: { state: s.state ?? "stopped", position: 0, duration: 0, seekable: false, buffering: false, detached: false },
    track: s.track ? titel3(s.track) : null,
    queue: { revision: 1, index: 0, length: (s.queue ?? []).length, play_next: 0, shuffle: false, repeat: "off", ...(current ? { current: titel3(current) } : {}) },
    settings: { volume: 0, muted: false, speed: 1, mono: false, eq: { preset: "Flat", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, visualizer: "Bars", theme: { name: "Attrappe" } },
  };
}

if (argv[0] === "--daemon") {
  if (existsSync(join(dirname(STATE), "daemonFails"))) process.exit(1);
  const meldung = process.env.AV_TEST_CLIAMP_DAEMON_MELDUNG;
  // writeSync, not console.error: the message must be out before process.exit — a pipe could lose it.
  if (meldung) {
    writeSync(2, `${meldung}\n`);
    process.exit(1);
  }
  // BUG-0429 (Issue #1551): mit AV_TEST_CLIAMP_FOREGROUND=1 bleibt `--daemon` wie das echte cliamp
  // (2.4.1: „run headless, serving IPC") im Vordergrund — der Prozess ist der Daemon. Er endet,
  // wenn der Zustand verschwindet (KILL), und meldet seine pid im Zustand.
  const foreground = process.env.AV_TEST_CLIAMP_FOREGROUND === "1";
  writeFileSync(STATE, JSON.stringify({ state: "stopped", queue: [], devices: [{ name: "Attrappe" }], caps: [...DEFAULT_CAPS], ...(foreground ? { pid: process.pid } : {}) }));
  if (!foreground) process.exit(0);
  setInterval(() => {
    if (!existsSync(STATE)) process.exit(0);
  }, 100);
  // Hält den Prozess oben: die Befehls-Auswertung darunter endet für `--daemon` mit Exit 1.
  await new Promise(() => undefined);
}

const s = state();
if (!s) {
  console.error("connect: daemon socket nicht erreichbar");
  process.exit(1);
}

if (argv[0] === "device" && argv[1] === "list") {
  for (const d of s.devices ?? []) console.log(`* ${d.name}`);
  process.exit(0);
} else if (argv[0] === "remote" && argv[1] === "state") {
  console.log(JSON.stringify(PROTOKOLL_3 ? zustand3(s) : { version: 2, id: "cliamp", ok: true, snapshot: s }));
} else if (argv[0] === "remote" && argv[1] === "capabilities") {
  console.log(
    JSON.stringify(
      PROTOKOLL_3
        ? { protocol: 3, app: "cliamp", version: "3.1.0-Attrappe", mode: "headless", methods: (s.caps ?? []).map((name) => ({ name: METHODE_3[name] ?? name, description: "", params: [] })), topics: THEMEN_3 }
        : { version: 2, id: "cliamp", ok: true, result: (s.caps ?? []).map((name) => ({ name })) },
    ),
  );
} else if (argv[0] === "remote" && argv[1] === "call") {
  const op = argv[2] ?? "";
  if (PROTOKOLL_3) {
    if (argv.includes("--wait")) {
      console.error("flag provided but not defined: -wait");
      process.exit(2);
    }
    if (!(s.caps ?? []).some((name) => METHODE_3[name] === op)) {
      console.error(JSON.stringify({ code: "unknown_method", message: `unknown method ${JSON.stringify(op)}: call capabilities for the list of methods` }));
      process.exit(1);
    }
    const queue = s.queue ?? [];
    const result = op === "device.list" ? { items: (s.devices ?? []).map((d) => ({ name: d.name, active: false })) } : op === "queue.list" ? { items: queue, offset: 0, total: queue.length, index: 0, revision: 1 } : { state: zustand3(s) };
    console.log(JSON.stringify(result));
    process.exit(0);
  }
  if (!(s.caps ?? []).includes(op)) process.exit(1);
  const now = new Date().toISOString();
  const result = op === "device" ? { devices: s.devices } : op === "queue.list" ? { total: (s.queue ?? []).length, items: s.queue ?? [] } : { ok: true };
  console.log(JSON.stringify({ version: 2, id: "cliamp", ok: true, job: { id: "fix", operation: op, state: "succeeded", created_at: now, started_at: now, finished_at: now, result } }));
} else if (argv[0] === "remote" && argv[1] === "events") {
  // The topics follow the command; without one cliamp prints `state`.
  const themen = argv.slice(2).length ? argv.slice(2) : ["state"];
  if (PROTOKOLL_3) {
    for (const thema of themen) {
      if (UMBENANNT_3[thema]) {
        console.error(`unknown topic ${JSON.stringify(thema)}: cliamp 3 uses ${UMBENANNT_3[thema]}`);
        process.exit(1);
      }
      if (!THEMEN_3.includes(thema)) {
        console.error(`unknown topic ${JSON.stringify(thema)}: the topics are ${THEMEN_3.join(", ")} and plugin.<id>.<event>`);
        process.exit(1);
      }
    }
  }
  let last = readFileSync(STATE, "utf8");
  if (PROTOKOLL_3) {
    let seq = 0;
    const zeile = (event, retained, data) => console.log(JSON.stringify({ version: 3, event, seq: ++seq, time_ms: Date.now(), retained, data }));
    // After the subscribe the server sends the last event of each topic, retained.
    for (const thema of themen) zeile(thema, true, zustand3(s));
    setInterval(() => {
      let now;
      try {
        now = readFileSync(STATE, "utf8");
      } catch {
        process.exit(1);
      }
      if (now !== last) {
        last = now;
        zeile("player", false, zustand3(JSON.parse(now)));
      }
    }, 100);
  } else {
    console.log(JSON.stringify({ event: "runtime.state", seq: 1, time: Math.floor(Date.now() / 1000), retained: true, data: { state: s.state, queue: s.queue ?? [] } }));
    setInterval(() => {
      let now;
      try {
        now = readFileSync(STATE, "utf8");
      } catch {
        process.exit(1);
      }
      if (now !== last) {
        last = now;
        console.log(JSON.stringify({ event: "runtime.state", seq: 2, time: Math.floor(Date.now() / 1000), retained: false, data: JSON.parse(now) }));
      }
    }, 100);
  }
} else if (argv[0] === "open") {
  process.exit(0);
} else {
  process.exit(1);
}
