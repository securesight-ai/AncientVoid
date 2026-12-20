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

// Anstelle von llama-server: either the loader aborts with its own message,
// or the server answers once the per-worker key is presented.
const standIn = (mode) => `#!${process.execPath}
import { createServer } from "node:http";
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
console.error("load_tensors: loading model tensors");
if (${JSON.stringify(mode)} === "abort") {
  console.error("llama_model_loader: unknown architecture: 'inkling2'");
  console.error("llama_model_load: error loading model");
  process.exit(1);
}
createServer((req, res) => {
  if (req.headers.authorization !== "Bearer " + process.env.LLAMA_API_KEY)
    return res.writeHead(401).end();
  if (req.url === "/v1/models")
    return res.end(JSON.stringify({ data: [{ id: arg("--alias") }] }));
  let body = "";
  req.on("data", (part) => (body += part));
  req.on("end", () =>
    res.end(
      JSON.stringify({ key: process.env.LLAMA_API_KEY, body: JSON.parse(body) }),
    ),
  );
}).listen(Number(arg("--port")), "127.0.0.1");
`;

let home;
let socket;
let server;
let journal;

async function start(mode) {
  writeFileSync(join(home, "tools/llama-b13517/llama-server"), standIn(mode), {
    mode: 0o755,
  });
  // The previous pool left its socket behind; only the new one may answer.
  rmSync(socket, { force: true });
  server = spawn(
    process.execPath,
    [fileURLToPath(new URL("./server.mjs", import.meta.url))],
    {
      env: {
        ...process.env,
        HOME: home,
        PROCFS: join(home, "proc"),
        RUNTIME_DIRECTORY: join(home, "run"),
      },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  journal = "";
  server.stderr.on("data", (part) => (journal += part));
  for (let i = 0; !existsSync(socket); i++) {
    if (i > 200) throw Error(journal);
    await delay(50);
  }
}

function ask(model, path = "/") {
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
    req.end(JSON.stringify({ model, messages: [] }));
  });
}

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "evo-pool-"));
  for (const dir of ["tools/llama-b13517", "run", "proc/pressure"])
    mkdirSync(join(home, dir), { recursive: true });
  writeFileSync(join(home, "proc/meminfo"), "MemAvailable: 104857600 kB\n");
  writeFileSync(
    join(home, "proc/pressure/memory"),
    "full avg10=0.00 avg60=0.00 avg300=0.00 total=0\n",
  );
  socket = join(home, "run/api.sock");
});

afterEach(async () => {
  // SIGTERM ends the pool alone. Production leaves the rest to systemd's
  // KillMode; here the stand-in must go, or it keeps the model's port.
  const pid = [...(journal ?? "").matchAll(/evo start \S+ pid (\d+)/g)].at(-1)?.[1];
  if (pid) {
    try {
      process.kill(Number(pid), "SIGTERM");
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

test("Ein gescheiterter Start nennt im Chat und im Journal den Grund von llama.cpp", async () => {
  await start("abort");
  const answer = await ask("gemma-4-12b");
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.text).error.message).toContain(
    "unknown architecture: 'inkling2'",
  );
  expect(journal).toContain(
    "evo llama gemma-4-12b llama_model_load: error loading model",
  );
});

test("Ein gestartetes Modell antwortet über den Pool nur mit dem Schlüssel seines Workers", async () => {
  await start("serve");
  const answer = await ask("gemma-4-12b");
  expect(answer.status).toBe(200);
  const echo = JSON.parse(answer.text);
  expect(echo.body.model).toBe("gemma-4-12b");
  expect(echo.key).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/);
  expect(journal).toMatch(/evo ready gemma-4-12b/);
});

test("Ein nicht im Katalog stehendes Modell startet nichts", async () => {
  await start("abort");
  const answer = await ask("inkling-2-small");
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.text).error.message).toContain(
    "Unbekanntes Evo-Modell",
  );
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

test("Schätzung nutzt den letzten bestätigten Start desselben Modells", async () => {
  await start("serve");
  const model = "gemma-4-12b";
  const first = await ask(model, "/warm");
  expect(first.text).toContain('"seconds":6');
  const cached = await ask(model, "/warm");
  expect(cached.text).not.toContain("seconds");
  const ms = Number(journal.match(/evo ready gemma-4-12b (\d+) ms/)[1]);
  process.kill(Number(journal.match(/evo start \S+ pid (\d+)/)[1]), "SIGTERM");
  await expect.poll(async () => (await ask(model, "/warm")).text, { timeout: 10_000 }).toContain(
    '"seconds":' + Math.ceil(ms / 1000),
  );
});
