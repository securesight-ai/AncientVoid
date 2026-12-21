#!/usr/bin/env node
// EPIC-P104 (ADR-0147): fixture daemon for the bridge integration test — the
// v2-IPC surface with state in a JSON file (AV_TEST_CLIAMP_STATE). Missing
// state file = daemon unreachable; `--daemon` recreates it unless a sibling
// file daemonFails exists (second restart must stay visible, AC-P104-1).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const STATE = process.env.AV_TEST_CLIAMP_STATE ?? join(process.env.TMPDIR ?? "/tmp", `cliamp-fake-${process.ppid}.json`);
const argv = process.argv.slice(2);
const DEFAULT_CAPS = ["play", "pause", "stop", "next", "prev", "seek", "speed", "volume", "device", "queue.list"];

function state() {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return null;
  }
}

if (argv[0] === "--daemon") {
  if (existsSync(join(dirname(STATE), "daemonFails"))) process.exit(1);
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
  console.log(JSON.stringify({ version: 2, id: "cliamp", ok: true, snapshot: s }));
} else if (argv[0] === "remote" && argv[1] === "capabilities") {
  console.log(JSON.stringify({ version: 2, id: "cliamp", ok: true, result: (s.caps ?? []).map((name) => ({ name })) }));
} else if (argv[0] === "remote" && argv[1] === "call") {
  const op = argv[2] ?? "";
  if (!(s.caps ?? []).includes(op)) process.exit(1);
  const now = new Date().toISOString();
  const result = op === "device" ? { devices: s.devices } : op === "queue.list" ? { total: (s.queue ?? []).length, items: s.queue ?? [] } : { ok: true };
  console.log(JSON.stringify({ version: 2, id: "cliamp", ok: true, job: { id: "fix", operation: op, state: "succeeded", created_at: now, started_at: now, finished_at: now, result } }));
} else if (argv[0] === "remote" && argv[1] === "events") {
  let last = readFileSync(STATE, "utf8");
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
} else if (argv[0] === "open") {
  process.exit(0);
} else {
  process.exit(1);
}
