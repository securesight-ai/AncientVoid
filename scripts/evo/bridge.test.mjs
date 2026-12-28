import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { apiKey, entry, halogen } from "./catalog.mjs";

// Anstelle von av-zugang: Pool-Aufrufe gehen an einen fingierten Pool, die
// Unit-Befehle an eine Datei ($FAKE_UNIT); jeder Aufruf steht in $FAKE_LOG.
const broker = `#!${process.execPath}
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
const [kind, name, ...rest] = process.argv.slice(2);
const env = process.env;
if (kind === "url") { process.stdout.write(env.FAKE_HALOGEN); process.exit(0); }
// $FAKE_WEG: Der Vermittler kommt nicht ans Ziel und sagt auf der Fehlerausgabe, warum.
if (env.FAKE_WEG) { process.stderr.write(env.FAKE_WEG + "\\n"); process.exit(255); }
if (name === "evo-securesight") {
  const action = rest.join(" ").match(/systemctl --user (\\S+)/)[1];
  appendFileSync(env.FAKE_LOG, "unit " + action + "\\n");
  if (action === "is-active") {
    const state = readFileSync(env.FAKE_UNIT, "utf8");
    process.stdout.write(state);
    process.exit(state === "active" ? 0 : 3);
  }
  writeFileSync(env.FAKE_UNIT, action === "start" ? env.FAKE_START : "inactive");
  process.exit(0);
}
// Die Brücke fragt Halogen ohne Schlüssel an seinem Anschluss: läuft die Unit, antwortet er 401.
if (rest.join(" ").includes("18099")) {
  process.stdout.write(readFileSync(env.FAKE_UNIT, "utf8") === "active" ? "401" : "000");
  process.exit(0);
}
const path = new URL(rest.join(" ").match(/http:\\/\\/localhost\\/\\S*/)[0]).pathname;
let body = "";
for await (const part of process.stdin) body += part;
appendFileSync(env.FAKE_LOG, "pool " + path + "\\n");
const up = request(
  env.FAKE_POOL + path,
  { method: "POST", headers: { "content-type": "application/json" } },
  (answer) => {
    process.stdout.write(
      "HTTP/1.1 " + answer.statusCode + " X\\r\\ncontent-type: " +
        answer.headers["content-type"] + "\\r\\n\\r\\n",
    );
    answer.pipe(process.stdout);
  },
);
up.end(body);
`;

const json = "application/json";
const ndjson = "application/x-ndjson";
const qwen4 = { status: 200, text: JSON.stringify({ key: null, body: { model: "qwen4-35b" } }) };
const short = "Evo: Zu wenig Grafikspeicher für Qwen4 35B A3B: braucht ca. 46 GiB, frei sind 30 GiB.";
const refused = {
  status: 507,
  text: JSON.stringify({ error: { message: short + " Halogen belegt den Rest." } }),
};
const holder = () => ({ status: 200, text: JSON.stringify({ holders: [halogen.holder] }) });
const nobody = () => ({ status: 200, text: JSON.stringify({ holders: [] }) });
const evict = (ids) => ({
  status: 200,
  text: JSON.stringify({ stopped: ids }),
});
const event = (value) => JSON.stringify(value) + "\n";
const check = event({ line: "Prüfe Grafikspeicher und laufende Modelle" });

let home;
let log;
let unit;
let scenario;
let server;
let journal;
let port;
const address = (srv) => {
  const { port: n } = srv.address();
  return "http://127.0.0.1:" + n;
};

// Der fingierte Pool antwortet je Pfad aus `scenario`; Halogen antwortet, wenn
// die Unit läuft, und hält einen Strom offen, bis `release()` ihn freigibt.
const pool = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const answer = await scenario[req.url]?.(JSON.parse(body));
  res.writeHead(answer.status, { "content-type": answer.type ?? json });
  res.end(answer.text);
});
let release = () => {};
let held = 0;
const engine = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const j = JSON.parse(body);
  if (readFileSync(unit, "utf8") !== "active") {
    res.writeHead(503, { "content-type": json });
    return res.end(JSON.stringify({ error: { message: "no backend" } }));
  }
  if (j.messages[0].content === "lange Antwort") {
    held++;
    await new Promise((done) => (release = done));
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write("data: " + JSON.stringify(j.messages[0].content) + "\n\n");
  res.end("data: [DONE]\n\n");
});

function post(path, body) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: { "content-type": json, authorization: "Bearer " + apiKey },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (part) => (text += part));
        res.on("end", () => resolve({ status: res.statusCode, text }));
        // Ein vorzeitig geschlossener Strom ist ein Fehler, kein Warten bis zur Frist.
        res.on("close", () => {
          if (!res.complete) reject(Error("Antwort vorzeitig beendet"));
        });
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

async function start(state = "active", startResult = "active", weg = "") {
  writeFileSync(join(home, "av-zugang"), broker, { mode: 0o755 });
  writeFileSync(unit, state);
  writeFileSync(log, "");
  scenario = {};
  held = 0;
  server = spawn(process.execPath, [fileURLToPath(new URL("./bridge.mjs", import.meta.url))], {
    env: {
      ...process.env,
      AV_ZUGANG: join(home, "av-zugang"),
      BRIDGE_PORT: String(port),
      FAKE_LOG: log,
      FAKE_UNIT: unit,
      FAKE_START: startResult,
      FAKE_POOL: poolUrl,
      FAKE_HALOGEN: address(engine),
      FAKE_WEG: weg,
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  journal = "";
  server.stderr.on("data", (part) => (journal += part));
  for (let i = 0; ; i++) {
    try {
      await globalThis.fetch(`http://127.0.0.1:${port}/v1/models`, {
        headers: { authorization: "Bearer " + apiKey },
      });
      return;
    } catch {
      if (i > 200) throw Error(journal);
      await delay(50);
    }
  }
}
const chat = (model, content = "Hallo") =>
  post("/v1/chat/completions", { model, stream: true, messages: [{ role: "user", content }] });
const warm = (model) => post("/v1/warm", { model });
const lines = (answer) => answer.text.trim().split("\n").map((line) => JSON.parse(line));
const calls = () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
const message = (answer) => JSON.parse(answer.text).error.message;
const stopped = () => calls().includes("unit stop");
let poolUrl;

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "evo-bridge-"));
  log = join(home, "log");
  unit = join(home, "unit");
  pool.listen(0, "127.0.0.1");
  engine.listen(0, "127.0.0.1");
  await Promise.all([once(pool, "listening"), once(engine, "listening")]);
  poolUrl = address(pool);
  // Der feste Anschluss der Brücke gehört dem laufenden Dienst: Der Test nimmt einen freien.
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  port = probe.address().port;
  await new Promise((done) => probe.close(done));
});

afterEach(async () => {
  release();
  if (server?.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
});

afterAll(async () => {
  rmSync(home, { recursive: true, force: true });
  pool.close();
  engine.close();
});

test("Passt ein Modell neben Halogen nicht, hält die Brücke Halogen an und startet es dann", async () => {
  await start();
  scenario = { "/": () => (stopped() ? qwen4 : refused), "/holders": holder };
  const answer = await chat("qwen4-35b");
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.text).body.model).toBe("qwen4-35b");
  expect(calls()).toEqual(["pool /", "pool /holders", "unit stop", "pool /"]);
  expect(journal).toContain("halogen stop");
});

test("Beim Vorwärmen steht die Zeile zum Anhalten im Strom, bevor das Modell lädt", async () => {
  await start();
  scenario = {
    "/warm": () =>
      stopped()
        ? { status: 200, type: ndjson, text: check + event({ seconds: 30 }) + event({ line: "Lädt das Modell" }) + event({ ready: true }) }
        : { status: 200, type: ndjson, text: check + event({ error: short + " Halogen belegt den Rest." }) },
    "/holders": holder,
  };
  expect(lines(await warm("qwen4-35b"))).toEqual([
    { line: "Prüfe Grafikspeicher und laufende Modelle" },
    { line: "Halogen wird angehalten" },
    { line: "Prüfe Grafikspeicher und laufende Modelle" },
    { seconds: 30 },
    { line: "Lädt das Modell" },
    { ready: true },
  ]);
});

test("Antwortet Halogen noch, weicht es nicht", async () => {
  await start();
  scenario = { "/": () => (stopped() ? qwen4 : refused), "/holders": holder };
  const pending = chat(halogen.id, "lange Antwort");
  await expect.poll(() => held).toBe(1);
  const answer = await chat("qwen4-35b");
  expect(answer.status).toBe(507);
  expect(message(answer)).toBe(
    "Evo: Halogen Qwen3.8 Flash Next antwortet noch in einer anderen Session. Warten, bis es fertig ist, dann erneut senden.",
  );
  // Die Brücke weiß, dass Halogen läuft: Sie hält es an, bevor es den Pool fragt.
  expect(calls()).toEqual(["unit is-active"]);
  release();
  expect((await pending).status).toBe(200);
  expect((await chat("qwen4-35b")).status).toBe(200);
  expect(calls()).toEqual(["unit is-active", "unit stop", "pool /"]);
});

test("Weiß die Brücke, dass Halogen läuft, weicht es vor dem ersten Versuch", async () => {
  await start();
  scenario = {
    "/": () => qwen4,
    "/evict": () => evict([]),
    "/warm": () => ({ status: 200, type: ndjson, text: check + event({ ready: true }) }),
  };
  expect((await chat(halogen.id)).status).toBe(200);
  expect(lines(await warm("muse-glimmer-1.5-30b-uncensored"))).toEqual([
    { line: "Halogen wird angehalten" },
    { line: "Prüfe Grafikspeicher und laufende Modelle" },
    { ready: true },
  ]);
  expect(calls()).toEqual(["unit is-active", "unit stop", "pool /warm"]);
});

test("Für Halogen weichen die Modelle des Pools, dann startet die Brücke die Unit und wartet auf die Antwort", async () => {
  await start("inactive");
  scenario = { "/evict": () => evict(["qwen4-35b", "muse-glimmer-1.5-30b-uncensored"]) };
  expect(lines(await warm(halogen.id))).toEqual([
    { line: "Warte auf die Speicherprüfung" },
    { line: "Stopp: " + entry("qwen4-35b").label },
    { line: "Stopp: " + entry("muse-glimmer-1.5-30b-uncensored").label },
    { line: "Startet Halogen" },
    { seconds: halogen.seconds },
    { ready: true },
  ]);
  expect(calls()).toEqual(["unit is-active", "pool /evict", "unit start"]);
  expect(await chat(halogen.id)).toMatchObject({ status: 200 });
  // Läuft Halogen, fragt die Brücke bei der nächsten Anfrage nicht mehr nach der Unit.
  expect(calls()).toEqual(["unit is-active", "pool /evict", "unit start"]);
});

test("Antwortet ein Modell des Pools noch, bleibt Halogen aus und der Grund steht im Strom", async () => {
  await start("inactive");
  scenario = {
    "/evict": () => ({ status: 507, text: JSON.stringify({ error: { message: "Evo: Qwen4 35B A3B ist noch in Gebrauch." } }) }),
  };
  expect(lines(await warm(halogen.id))).toEqual([
    { line: "Warte auf die Speicherprüfung" },
    {
      error:
        "Evo: Halogen Qwen3.8 Flash Next braucht den Grafikspeicher allein. Qwen4 35B A3B ist noch in Gebrauch.",
    },
  ]);
  expect(calls()).toEqual(["unit is-active", "pool /evict"]);
});

test("Startet die Unit nicht, steht ihr Zustand im Grund", async () => {
  await start("inactive", "failed");
  scenario = { "/evict": () => evict([]) };
  expect(lines(await warm(halogen.id)).at(-1)).toEqual({
    error:
      "Evo: Halogen Qwen3.8 Flash Next startet nicht (Unit failed). Das Journal der Unit auf dem Evo nennt den Grund.",
  });
  expect(calls()).toEqual(["unit is-active", "pool /evict", "unit start", "unit is-active"]);
});

test("Lehnt der Pool ohne Halogen als Grund ab, reicht die Brücke den Satz unverändert", async () => {
  await start();
  scenario = { "/": () => refused, "/holders": nobody };
  const answer = await chat("qwen4-35b");
  expect(answer.status).toBe(507);
  expect(message(answer)).toBe(short + " Halogen belegt den Rest.");
  expect(calls()).toEqual(["pool /", "pool /holders"]);
});

test("Kommt der Vermittler nicht ans Evo, steht seine Zeile im Journal und im Satz für Chat und Vorwärmen", async () => {
  const weg = "ssh: connect to host evox2-securesight.netbird.selfhosted port 22: No route to host";
  await start("active", "active", weg);
  const satz =
    "Evo: über den Vermittler nicht erreichbar — " + weg +
    " (Zugänge evo, evo-securesight und evo-qwen sowie den Pool-Dienst auf dem Evo prüfen).";
  const answer = await chat("qwen4-35b");
  expect(answer.status).toBe(502);
  expect(message(answer)).toBe(satz);
  expect(lines(await warm(halogen.id)).at(-1)).toEqual({ error: satz });
  // Das Journal des Hub-Rechners nennt den Grund in der Zeile der Brücke, nicht nur davor.
  expect(journal).toContain("evo-bridge fehler " + weg);
});

test("Hält jemand anderes Halogen an, startet die Brücke es für die nächste Anfrage neu", async () => {
  await start();
  scenario = { "/evict": () => evict([]) };
  expect((await chat(halogen.id)).status).toBe(200);
  writeFileSync(unit, "inactive");
  expect((await chat(halogen.id)).status).toBe(200);
  expect(calls()).toEqual(["unit is-active", "unit is-active", "pool /evict", "unit start"]);
});

test("Während ein Pool-Start unterwegs ist, kann Halogen nicht dazwischen starten", async () => {
  await start("inactive");
  let resume;
  const pending = new Promise((resolve) => { resume = resolve; });
  scenario = { "/": () => pending, "/evict": () => evict([]) };
  const chatRequest = chat("qwen4-35b");
  try {
    await expect.poll(() => calls()).toContain("pool /");
    const result = lines(await warm(halogen.id));
    expect(result.at(-1).error).toContain("Pool");
    expect(result.at(-1).busy).toBe(true);
    expect(calls()).not.toContain("unit start");
  } finally {
    resume(qwen4);
    await chatRequest;
  }
});

test("Vorwärmen wartet auf Halogen und leitet Belegung des Pools ohne Stopp weiter", async () => {
  await start();
  const pending = chat(halogen.id, "lange Antwort");
  await expect.poll(() => held).toBe(1);
  expect(lines(await warm("qwen4-35b")).at(-1).busy).toBe(true);
  expect(stopped()).toBe(false);
  release();
  await pending;
  const busy = { error: "Evo: Eine Antwort läuft.", busy: true };
  scenario = { "/warm": () => ({ status: 200, type: ndjson, text: event(busy) }) };
  expect(lines(await warm("qwen4-35b")).at(-1)).toEqual(busy);
});
