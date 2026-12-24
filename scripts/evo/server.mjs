import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { pipeline } from "node:stream/promises";
import { plan } from "./pool.mjs";

import { models } from "./catalog.mjs";

const pool = new Map();
// Cold starts only. A cache hit or a failed load must not shorten the estimate.
const loadSeconds = new Map();
const base = (port) => "http://127.0.0.1:" + port;
// The service reads the real procfs; tests supply their own memory numbers.
const proc = process.env.PROCFS ?? "/proc";
const loomBin = process.env.LOOM_BIN ?? process.env.HOME + "/.local/bin/loom-serve";
// The measured runs from 2026-12-23 pinned every engine to this device line.
const device = "amdgpu://?completion_spin_ns=4294967295";
// systemd keeps stderr: this is the only place a start, a stop or a loader
// error becomes visible.
const log = (event, id, text) =>
  process.stderr.write(
    `${new Date().toISOString()} evo ${event} ${id}${text ? " " + text : ""}\n`,
  );
function gib(file, key) {
  const line = readFileSync(file, "utf8")
    .split("\n")
    .find((s) => s.startsWith(key + ":"));
  return Number(line?.split(/\s+/)[1]) / 1048576;
}
async function stop(worker) {
  if (worker.child.kill()) {
    log("stop", worker.id);
    const timer = setTimeout(() => worker.child.kill("SIGKILL"), 5000);
    await worker.done;
    clearTimeout(timer);
  }
}
async function acquire(id, report = () => {}) {
  const cfg = models.get(id);
  let worker = pool.get(id);
  if (worker) {
    worker.busy++;
    return worker;
  }
  const running = [...pool.values()];
  const resident = running.reduce(
    (sum, w) => sum + gib(proc + "/" + w.child.pid + "/status", "RssAnon"),
    0,
  );
  const victims = plan(
    gib(proc + "/meminfo", "MemAvailable"),
    resident,
    running,
    cfg.limit,
    readFileSync(proc + "/pressure/memory", "utf8"),
  );
  if (!victims)
    throw Error(
      "Evo: Anhaltender Speicherdruck oder RAM-Budget erschöpft. Aktive Modelle bleiben geladen.",
    );
  for (const victim of victims) {
    report({ line: "Stopp: " + victim.id });
    await stop(victim);
  }
  if (victims.length) return acquire(id, report);
  report({ seconds: loadSeconds.get(id) ?? cfg.seconds });
  const child = spawn(
    loomBin,
    [
      "--model=" + cfg.dir,
      "--device=" + device,
      "--listen=127.0.0.1:" + cfg.port,
      ...(cfg.args ?? []),
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  // Keep what the engine says: the journal gets every line, a failed start
  // returns the last ones to the chat instead of a bare "failed".
  const lines = [];
  const rest = new Map();
  const feed = (pipe, part) => {
    rest.set(pipe, (rest.get(pipe) ?? "") + part);
    for (
      let at = rest.get(pipe).indexOf("\n");
      at >= 0;
      at = rest.get(pipe).indexOf("\n")
    ) {
      const line = rest.get(pipe).slice(0, at);
      rest.set(pipe, rest.get(pipe).slice(at + 1));
      if (/^(load|ready|listen|error|fail|oom)/i.test(line)) report({ line: line.slice(0, 240) });
      lines.push(line);
      if (lines.length > 12) lines.shift();
      log("loom", id, line);
    }
  };
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (part) => feed("out", part));
  child.stderr.on("data", (part) => feed("err", part));
  const began = Date.now();
  worker = { ...cfg, id, url: base(cfg.port), busy: 1, child };
  pool.set(id, worker);
  log("start", id, "pid " + child.pid);
  worker.done = once(child, "close")
    .catch(() => {})
    .finally(() => pool.delete(id));
  try {
    for (let i = 0; i < 240 && pool.has(id); i++) {
      await delay(500);
      const r = await globalThis
        .fetch(worker.url + "/v1/models", {
          signal: globalThis.AbortSignal.timeout(1500),
        })
        .catch(() => null);
      if (r?.ok && (await r.json()).data?.some((m) => m.id === cfg.servedId)) {
        report = () => {};
        const ms = Date.now() - began;
        loadSeconds.set(id, Math.ceil(ms / 1000));
        log("ready", id, ms + " ms");
        return worker;
      }
    }
    throw Error(
      lines.length
        ? "Evo: Start fehlgeschlagen für " +
            id +
            ": " +
            lines.slice(-2).join(" | ").slice(-300)
        : "Evo: Start fehlgeschlagen für " + id + " ohne Meldung von loom-serve",
    );
  } catch (e) {
    await stop(worker);
    throw e;
  }
}
// The pool serves catalog ids; each engine only knows its own model id and its
// measured thinking setting. Both are pinned here, not in the harnesses.
function shape(cfg, j) {
  j.model = cfg.servedId;
  if (cfg.think === "low") {
    j.reasoning_effort = "low";
    if (j.chat_template_kwargs) delete j.chat_template_kwargs.enable_thinking;
  }
  if (cfg.think === "off") {
    delete j.reasoning_effort;
    j.chat_template_kwargs = { ...(j.chat_template_kwargs ?? {}), enable_thinking: false };
  }
  return j;
}
// Serialize admissions through readiness, never the generations themselves.
let queue = Promise.resolve();
function exclusive(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}
setInterval(
  () =>
    exclusive(async () => {
      for (const w of pool.values())
        if (!w.busy && Date.now() - w.last > 300000) await stop(w);
    }),
  30000,
);

const socket = process.env.RUNTIME_DIRECTORY + "/api.sock";
rmSync(socket, { force: true });
createServer(async (req, res) => {
  let worker;
  const warm = req.url === "/warm";
  const send = (event) => {
    if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event) + "\n");
  };
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) body += part;
    const j = JSON.parse(body);
    const cfg = models.get(j.model);
    if (!cfg) throw Error("Unbekanntes Evo-Modell");
    if (warm) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      send({ line: "Warte auf Speicherprüfung" });
    }
    worker = await exclusive(() => {
      if (res.destroyed) return null;
      if (warm) send({ line: "Prüfe RAM und laufende Modelle" });
      return acquire(j.model, warm ? send : undefined);
    });
    if (warm) {
      if (worker) send({ ready: true });
      return res.end();
    }
    if (res.destroyed) return;
    const upstream = await globalThis.fetch(
      worker.url + "/v1/chat/completions",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(shape(cfg, j)),
        signal: globalThis.AbortSignal.timeout(900000),
      },
    );
    // Loom survives a failed model load and answers "unavailable" forever.
    // Such a worker must not stay in the pool: answer, then eject it so the
    // next request starts fresh.
    if (upstream.status === 503) {
      const text = await upstream.text();
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(text);
      if (text.includes("loom_route_error")) await stop(worker);
      return;
    }
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type"),
    });
    await pipeline(upstream.body, res);
  } catch (e) {
    if (warm && res.headersSent) {
      send({ error: e.message });
      return res.end();
    }
    if (!res.headersSent)
      res
        .writeHead(503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: { message: e.message } }));
    else res.destroy();
  } finally {
    if (worker) {
      worker.busy--;
      worker.last = Date.now();
    }
  }
}).listen(socket);
