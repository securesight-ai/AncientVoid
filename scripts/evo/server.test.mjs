import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { models as catalog } from "./catalog.mjs";

// Anstelle von loom-serve: either the loader aborts with its own message,
// or the server answers with the catalog's model id for the requested dir.
const standIn = (mode) => `#!${process.execPath}
import { createServer } from "node:http";
import { existsSync, writeFileSync } from "node:fs";
import { models } from ${JSON.stringify(
  fileURLToPath(new URL("./catalog.mjs", import.meta.url)),
)};
const arg = (name) =>
  (process.argv.find((a) => a.startsWith(name + "=")) ?? "").slice(name.length + 1);
const entry = [...models.values()].find((m) => m.dir === arg("--model"));
console.error("load_tensors: loading model tensors");
if (${JSON.stringify(mode)} === "abort") {
  console.error("error: model load failed for " + arg("--model"));
  process.exit(1);
}
let served = false;
createServer((req, res) => {
  let body = "";
  req.on("data", (part) => (body += part));
  req.on("end", () => {
    if (req.url === "/v1/models")
      return res.end(JSON.stringify({ data: [{ id: entry.servedId }] }));
    if (${JSON.stringify(mode)} === "routeerror" && !existsSync(process.env.HOME + "/seen")) {
      writeFileSync(process.env.HOME + "/seen", "");
      res.writeHead(503, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "model is unavailable; inspect /v1/status", type: "loom_route_error" } }));
    }    res.end(JSON.stringify({ key: req.headers.authorization ?? null, body: body && JSON.parse(body) }));
  });
}).listen(Number(arg("--listen").split(":").pop()), "127.0.0.1");
`;

let home;
let socket;
let server;
let journal;

async function start(mode) {
  writeFileSync(join(home, "loom-serve"), standIn(mode), { mode: 0o755 });
  // The previous pool left its socket behind; only the new one may answer.
  rmSync(socket, { force: true });
  server = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], {
    env: {
      ...process.env,
      HOME: home,
      LOOM_BIN: join(home, "loom-serve"),
      PROCFS: join(home, "proc"),
      RUNTIME_DIRECTORY: join(home, "run"),
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  journal = "";
  server.stderr.on("data", (part) => (journal += part));
  for (let i = 0; !existsSync(socket); i++) {
    if (i > 200) throw Error(journal);
    await delay(50);
  }
}

function ask(model, path = "/", extra = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath: socket,
        path,
        method: "POST",
        headers: { "content-type": "application/json" },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (part) => (text += part));
        res.on("end", () => resolve({ status: res.statusCode, text }));
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify({ model, messages: [], ...extra }));
  });
}

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "evo-pool-"));
  for (const dir of ["run", "proc/pressure"]) mkdirSync(join(home, dir), { recursive: true });
  writeFileSync(join(home, "proc/meminfo"), "MemAvailable: 104857600 kB\n");
  writeFileSync(
    join(home, "proc/pressure/memory"),
    "full avg10=0.00 avg60=0.00 avg300=0.00 total=0\n",
  );
  socket = join(home, "run/api.sock");
});

afterEach(async () => {
  // SIGTERM ends the pool alone. Production leaves the rest to systemd's
  // KillMode; here the stand-ins must go, or they keep the models' ports.
  for (const pid of [...(journal ?? "").matchAll(/evo start \S+ pid (\d+)/g)].map((m) => Number(m[1]))) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // an aborted loader is already gone
    }
  }
  if (server?.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
});

afterAll(() => rmSync(home, { recursive: true, force: true }));

test("Ein gescheiterter Start nennt im Chat und im Journal den Grund von Loom", async () => {
  await start("abort");
  const answer = await ask("gemma-4-12b");
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.text).error.message).toContain("model load failed");
  expect(journal).toContain(
    "evo loom gemma-4-12b error: model load failed",
  );
});

test("Der Pool antwortet nur dem Katalogmodell und setzt die gemessene Denkstufe", async () => {
  await start("serve");
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  expect(echo.body.model).toBe(catalog.get("gemma-4-12b").servedId);
  expect(echo.body.chat_template_kwargs).toEqual({ enable_thinking: false });
  expect(echo.key).toBeNull();
  // Der zweite Start liest den Arbeitsspeicher des ersten Workers aus der Procfs.
  const pid = Number(journal.match(/evo start gemma-4-12b pid (\d+)/)[1]);
  mkdirSync(join(home, "proc", String(pid)), { recursive: true });
  writeFileSync(join(home, "proc", String(pid), "status"), "RssAnon:\t524288 kB\n");
  const muse = JSON.parse((await ask("muse-glimmer-1.5-30b-uncensored", "/", { reasoning_effort: "high" })).text);
  expect(muse.body.model).toBe(catalog.get("muse-glimmer-1.5-30b-uncensored").servedId);
  expect(muse.body.reasoning_effort).toBe("low");
});

test("Ein nicht im Katalog stehendes Modell startet nichts", async () => {
  await start("serve");
  const answer = await ask("ministral-3-14b");
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.text).error.message).toContain("Unbekanntes Evo-Modell");
  expect(journal).not.toContain("evo start");
});

test("Vorwärmen streamt Loader und Bereitschaft ohne Chat", async () => {
  await start("serve");
  const { text } = await ask("nemochonk-nano-95b-a7b", "/warm");
  const events = text.trim().split("\n").map((line) => JSON.parse(line));
  expect(events).toContainEqual({ line: "load_tensors: loading model tensors" });
  expect(events.at(-1)).toEqual({ ready: true });
  expect(text).not.toContain("key");
});

test("Ein Worker ohne Modellroute fliegt aus dem Pool", async () => {
  await start("routeerror");
  const first = await ask("inkling-2-mini");
  expect(first.status).toBe(503);
  expect(JSON.parse(first.text).error.type).toBe("loom_route_error");
  await expect.poll(() => journal).toContain("evo stop inkling-2-mini");
  const second = await ask("inkling-2-mini");
  expect(JSON.parse(second.text).body.model).toBe(
    catalog.get("inkling-2-mini").servedId,
  );
});

test("Schätzung nutzt den letzten bestätigten Start desselben Modells", async () => {
  await start("serve");
  const model = "gemma-4-12b";
  const first = await ask(model, "/warm");
  expect(first.text).toContain('"seconds":' + catalog.get(model).seconds);
  const cached = await ask(model, "/warm");
  expect(cached.text).not.toContain("seconds");
  const ms = Number(journal.match(/evo ready gemma-4-12b (\d+) ms/)[1]);
  process.kill(Number(journal.match(/evo start \S+ pid (\d+)/)[1]), "SIGTERM");
  await expect
    .poll(async () => (await ask(model, "/warm")).text, { timeout: 10_000 })
    .toContain('"seconds":' + Math.ceil(ms / 1000));
});
