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
const base = (port) => "http://127.0.0.1:" + port;
function gib(file, key) {
  const line = readFileSync(file, "utf8")
    .split("\n")
    .find((s) => s.startsWith(key + ":"));
  return Number(line?.split(/\s+/)[1]) / 1048576;
}
async function stop(worker) {
  if (worker.child.kill()) {
    const timer = setTimeout(() => worker.child.kill("SIGKILL"), 5000);
    await worker.done;
    clearTimeout(timer);
  }
}
async function acquire(id) {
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
    (sum, w) => sum + gib("/proc/" + w.child.pid + "/status", "RssAnon"),
    0,
  );
  const victims = plan(
    gib("/proc/meminfo", "MemAvailable"),
    resident,
    running,
    cfg.limit,
    readFileSync("/proc/pressure/memory", "utf8"),
  );
  if (!victims)
    throw Error(
      "Evo: Anhaltender Speicherdruck oder RAM-Budget erschöpft. Aktive Modelle bleiben geladen.",
    );
  for (const victim of victims) await stop(victim);
  if (victims.length) return acquire(id);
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
      stdio: "ignore",
    },
  );
  worker = { ...cfg, url: base(cfg.port), busy: 1, child, key };
  pool.set(id, worker);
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
      if (r?.ok && (await r.json()).data?.some((m) => m.id === id))
        return worker;
    }
    throw Error("Evo: Start fehlgeschlagen für " + id);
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
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) body += part;
    const { model } = JSON.parse(body);
    if (!models.has(model)) throw Error("Unbekanntes Evo-Modell");
    worker = await exclusive(() => (res.destroyed ? null : acquire(model)));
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
