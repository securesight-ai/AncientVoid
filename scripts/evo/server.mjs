import { randomUUID } from "node:crypto";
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
  // A manually started Qwen owns 8082. Never stop it or start a duplicate.
  if (id === "qwen4-35b") {
    const response = await globalThis
      .fetch(base(8082) + "/v1/models", {
        signal: globalThis.AbortSignal.timeout(3000),
      })
      .catch((e) => {
        if (e.cause?.code !== "ECONNREFUSED") throw e;
      });
    if (response) {
      if (!(await response.json()).data?.some((m) => m.id === cfg.path))
        throw Error("Anderes Modell auf 8082");
      return { url: base(8082), busy: 1 };
    }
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
  const dir = process.env.HOME + "/tools/llama-b13517";
  const key = randomUUID();
  const child = spawn(
    dir + "/llama-server",
    [
      "-m",
      cfg.path,
      "--alias",
      id,
      "--host",
      "127.0.0.1",
      "--port",
      String(cfg.port),
      "--device",
      "none",
      "--load-mode",
      "none",
      "-c",
      String(cfg.context),
      "--no-context-shift",
      "--no-webui",
      "--cache-ram",
      "512",
      "-np",
      "1",
      "--jinja",
      "--threads",
      "8",
    ],
    {
      env: { ...process.env, LD_LIBRARY_PATH: dir, LLAMA_API_KEY: key },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  // Keep what llama.cpp says: the journal gets every line, a failed start
  // returns the last ones to the chat instead of a bare "failed".
  const lines = [];
  let rest = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (part) => {
    rest += part;
    for (let at = rest.indexOf("\n"); at >= 0; at = rest.indexOf("\n")) {
      const line = rest.slice(0, at);
      rest = rest.slice(at + 1);
      if (/^(load_tensors|llama_model_load|llama_context|[\d.]+ I srv\s+(load_model: loading model|server_run_i: model loaded)|main: (loading|model loaded))/.test(line))
        report({ line: line.replaceAll(key, "[…]").slice(0, 240) });
      lines.push(line.replaceAll(key, "[…]"));
      if (lines.length > 12) lines.shift();
      log("llama", id, line.replaceAll(key, "[…]"));
    }
  });
  const began = Date.now();
  worker = { ...cfg, id, url: base(cfg.port), busy: 1, child, key };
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
          headers: { Authorization: "Bearer " + key },
          signal: globalThis.AbortSignal.timeout(1500),
        })
        .catch(() => null);
      if (r?.ok && (await r.json()).data?.some((m) => m.id === id)) {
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
        : "Evo: Start fehlgeschlagen für " + id + " ohne Meldung von llama-server",
    );
  } catch (e) {
    await stop(worker);
    throw e;
  }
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
    const { model } = JSON.parse(body);
    if (!models.has(model)) throw Error("Unbekanntes Evo-Modell");
    if (warm) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      send({ line: "Warte auf Speicherprüfung" });
    }
    worker = await exclusive(() => {
      if (res.destroyed) return null;
      if (warm) send({ line: "Prüfe RAM und laufende Modelle" });
      return acquire(model, warm ? send : undefined);
    });
    if (warm) {
      if (worker) send({ ready: true });
      return res.end();
    }
    if (res.destroyed) return;
    const headers = { "Content-Type": "application/json" };
    if (worker.key) headers.Authorization = "Bearer " + worker.key;
    const upstream = await globalThis.fetch(
      worker.url + "/v1/chat/completions",
      {
        method: "POST",
        headers,
        body,
        signal: globalThis.AbortSignal.timeout(900000),
      },
    );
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
