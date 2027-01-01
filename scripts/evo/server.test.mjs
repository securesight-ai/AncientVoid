import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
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

// Anstelle von loom-serve. Es meldet seine Registrierung über /v1/status, schreibt
// jede Chat-Anfrage nach $HOME/chats und belegt Grafikspeicher, solange es läuft
// ($HOME/loaded-<Port>, see kfd probe).
const standIn = (mode) => `#!${process.execPath}
import { createServer } from "node:http";
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { models } from ${JSON.stringify(
  fileURLToPath(new URL("./catalog.mjs", import.meta.url)),
)};
const arg = (name) =>
  (process.argv.find((a) => a.startsWith(name + "=")) ?? "").slice(name.length + 1);
const mode = ${JSON.stringify(mode)};
const home = process.env.HOME;
const entry = [...models.values()].find((m) => m.dir === arg("--model"));
const port = Number(arg("--listen").split(":").pop());
if (mode === "abort") {
  console.error("error: model load failed for " + arg("--model"));
  process.exit(1);
}
const exhausted = async () => {
  console.error("IREE HAL device event: type=driver_failure severity=error");
  console.error('  driver_failure: status=RESOURCE_EXHAUSTED(8) message="[memory_create] libamdf ERRNO status 0x0000000C"');
};
let state = mode === "oom" ? "preparing" : "ready";
const slow = () => {
  try { return Number(readFileSync(home + "/slow", "utf8").trim()); } catch { return 0; }
};
const chats = home + "/chats";
process.on("SIGTERM", () => {
  // „lateline“: Die Treibermeldung kommt erst mit dem Ende, synchron durch die Röhre.
  if (mode === "lateline" && !existsSync(home + "/said")) {
    writeFileSync(home + "/said", "");
    writeSync(2, "IREE HAL device event: type=driver_failure severity=error\\n");
  }
  try { unlinkSync(home + "/loaded-" + port); } catch {}
  process.exit(0);
});
createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  if (req.url === "/v1/models")
    return res.end(JSON.stringify({ data: state === "ready" ? [{ id: entry.servedId }] : [] }));
  if (req.url === "/v1/status") {
    if (mode === "oom") { await exhausted(); state = "failed"; }
    return res.end(JSON.stringify({ data: [{ id: entry.servedId, loom: { registration: state } }] }));
  }
  // EPIC-P131 T131.5: die Endpunkte der Sonde — /metrics aus $HOME/metrics-<Port> (sonst 404 wie loom-serve), /health.
  if (req.url === "/metrics") {
    try { return res.end(readFileSync(home + "/metrics", "utf8")); } catch { res.writeHead(404); return res.end("unknown service endpoint"); }
  }
  if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
  appendFileSync(chats, body + "\\n");
  if (mode === "loadfail") { await exhausted(); state = "failed"; return req.socket.destroy(); }
  // Der Probelauf des Pools (max_tokens 1) besteht; die erste echte Anfrage scheitert —
  // auch im zweiten Stellvertreter nicht noch einmal.
  const seen = home + "/routeerror-seen";
  if (mode === "routeerror" && JSON.parse(body).max_tokens !== 1 && !existsSync(seen)) {
    writeFileSync(seen, "");
    state = "failed";
    res.writeHead(503, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "model is unavailable; inspect /v1/status", type: "loom_route_error" } }));
  }
  // Ein Stück, das „data: [DONE]“ nur als Text des Modells trägt, dann ohne Schluss („donetext“).
  if (JSON.parse(body).max_tokens !== 1 && mode === "donetext" && !existsSync(home + "/broke")) {
    writeFileSync(home + "/broke", "");
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write('data: {"choices":[{"delta":{"content":"sieht aus wie data: [DONE] im Text"},"finish_reason":null}]}\\n\\n');
    return res.end();
  }
  // Am 26.12.2026 endete die Antwort von loom-serve ohne Schluss: Der Grafikprozessor
  // hatte die Rechnung verloren. Einmal ohne ein Stück („breakonce“), immer („breakalways“)
  // oder nach einem schon gelieferten Stück („breakafter“); in „lateline“ ohne die Meldung,
  // die erst mit dem Ende des Stellvertreters kommt.
  const broke = home + "/broke";
  const real = JSON.parse(body).max_tokens !== 1;
  if (real && (mode === "breakalways" || ((mode === "breakonce" || mode === "breakafter" || mode === "lateline") && !existsSync(broke)))) {
    writeFileSync(broke, "");
    if (mode !== "lateline") console.error("IREE HAL device event: type=driver_failure severity=error");
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (mode === "breakafter") res.write('data: {"choices":[{"delta":{"content":"Stück"},"finish_reason":null}]}\\n\\n');
    return res.end();
  }
  if (mode === "parallel" && JSON.parse(body).stream) return res.end();
  // Muse Glimmer schreibt den Empfänger mit Namensraum („bash.bash“); loom-serve gibt jeden Aufruf
  // als ein Stück. Die erste Stromzeile bricht hier zusätzlich mitten im Namen.
  if (real && mode === "namespace") {
    const j = JSON.parse(body);
    const call = (index, name) => ({ index, id: "call_1_" + index, type: "function", function: { name, arguments: "{}" } });
    const line = (delta) => "data: " + JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] }) + "\\n\\n";
    if (!j.stream)
      return res.end(
        JSON.stringify({
          choices: [{ message: { role: "assistant", tool_calls: [call(0, "bash.bash"), call(1, "foo.bar")] }, finish_reason: "tool_calls" }],
        }),
      );
    res.writeHead(200, { "content-type": "text/event-stream" });
    const first = line({ tool_calls: [call(0, "bash.bash"), call(1, "read")] });
    const at = first.indexOf("bash.bash") + 5;
    res.write(first.slice(0, at));
    res.write(first.slice(at));
    res.write(line({ tool_calls: [call(2, "foo.bar"), call(3, "web.search")] }));
    res.write(line({ content: "data: [DONE] steht im Text" }));
    res.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }) + "\\n\\n");
    return res.end("data: [DONE]\\n\\n");
  }
  // EPIC-P131 T131.5: ein Strom mit Inhalt-Stücken — Zahl aus $HOME/pieces, Pause je Stück aus $HOME/slow,
  // $HOME/hold hält den Strom offen. „usage“ beantwortet stream_options.include_usage mit einem
  // usage-Schluss, „nousage“ lehnt die Option mit 400 ab (dann bleibt der Strom ohne sie, ohne usage).
  if (mode === "usage" || mode === "nousage") {
    const j = JSON.parse(body);
    const sse = (obj) => "data: " + JSON.stringify(obj) + "\\n\\n";
    const usageSchluss = (n) => 'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":' + n + "}}\\n\\n";
    if (j.max_tokens === 1) {
      // BUG-0521: $HOME/holdprove hält den Probelauf offen — das Modell steht dann „lädt“ in der Tafel.
      while (existsSync(home + "/holdprove")) await new Promise((done) => setTimeout(done, 20));
      if (mode === "nousage" && j.stream_options) {
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: { message: "stream_options is not supported" } }));
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.flushHeaders();
      if (mode === "usage") res.write(usageSchluss(1));
      res.write(sse({ choices: [{ index: 0, delta: { content: "O" }, finish_reason: "stop" }] }));
      return res.end("data: [DONE]\\n\\n");
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.flushHeaders();
    let n = 5;
    try { n = Number(readFileSync(home + "/pieces", "utf8").trim()) || 5; } catch {}
    for (let i = 0; i < n; i++) {
      const pause = slow();
      if (pause) await new Promise((done) => setTimeout(done, pause));
      res.write(sse({ choices: [{ index: 0, delta: { content: "Stück " + i }, finish_reason: null }] }));
    }
    while (existsSync(home + "/hold")) await new Promise((done) => setTimeout(done, 20));
    // Wie loom-serve: der usage-Schluss kommt nur, wenn die Anfrage darum bittet (stream_options.include_usage).
    if (mode === "usage" && j.stream_options?.include_usage === true) res.write(usageSchluss(n));
    res.write(sse({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }));
    return res.end("data: [DONE]\\n\\n");
  }
  const ms = slow();
  if (ms) await new Promise((done) => setTimeout(done, ms));
  res.end(JSON.stringify({ key: req.headers.authorization ?? null, body: body && JSON.parse(body), choices: [{ finish_reason: "stop" }] }));
}).listen(port, "127.0.0.1", () => writeFileSync(home + "/loaded-" + port, String(Math.round(entry.limit * 0.9 * 2 ** 30))));
`;

// Sagt statt /dev/kfd, wie viel Grafikspeicher frei ist: $HOME/kfd in GiB,
// abzüglich dessen, was die Stellvertreter gerade belegen.
const kfdProbe = `#!${process.execPath}
import { readFileSync, readdirSync } from "node:fs";
const home = process.env.HOME;
let free = 200 * 2 ** 30;
try { free = Number(readFileSync(home + "/kfd", "utf8").trim()) * 2 ** 30; } catch {}
for (const name of readdirSync(home))
  if (name.startsWith("loaded-")) free -= Number(readFileSync(home + "/" + name, "utf8"));
process.stdout.write(String(Math.round(free)));
`;

let home;
let socket;
let server;
let journal;

async function start(mode, extraEnv = {}) {
  writeFileSync(join(home, "loom-serve"), standIn(mode), { mode: 0o755 });
  // The previous pool left its socket behind; only the new one may answer.
  rmSync(socket, { force: true });
  server = spawn(process.execPath, ["--import", join(home, "ports.mjs"), fileURLToPath(new URL("./server.mjs", import.meta.url))], {
    env: {
      ...process.env,
      HOME: home,
      EVO_RESET_MS: "0",
      KFD_PROBE: join(home, "kfd-probe"),
      LOOM_BIN: join(home, "loom-serve"),
      PROCFS: join(home, "proc"),
      RUNTIME_DIRECTORY: join(home, "run"),
      ...extraEnv,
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
const free = (gib) => writeFileSync(join(home, "kfd"), gib + "\n");
const chats = () =>
  existsSync(join(home, "chats"))
    ? readFileSync(join(home, "chats"), "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
const message = (answer) => JSON.parse(answer.text).error.message;
// EPIC-P131: die Tafel — Liste und Detail am Socket (nur lesen, leerer Körper wie bei der Brücke).
const status = (path = "/status") => ask("", path);
// Der Stellvertreter lauscht auf dem umgeschriebenen Zufallsport; die Exposition liegt daher portunabhängig.
const exponieren = (text) => writeFileSync(join(home, "metrics"), text);
const bis = async (fn, ms = 3000) => {
  for (const Ende = Date.now() + ms; ; await delay(25)) {
    const wert = await fn();
    if (wert !== undefined && wert !== null && wert !== false) return wert;
    if (Date.now() > Ende) throw Error("zeitüberschreitung in bis()");
  }
};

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
const warmEvents = async (model) =>
  (await ask(model, "/warm")).text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "evo-pool-"));
  for (const dir of ["run", "proc/pressure"]) mkdirSync(join(home, dir), { recursive: true });
  writeFileSync(join(home, "proc/meminfo"), "MemAvailable: 104857600 kB\n");
  writeFileSync(
    join(home, "proc/pressure/memory"),
    "full avg10=0.00 avg60=0.00 avg300=0.00 total=0\n",
  );
  writeFileSync(join(home, "kfd-probe"), kfdProbe, { mode: 0o755 });
  // Produktionsports können durch einen aktiven EVO-Tunnel belegt sein.
  writeFileSync(join(home, "ports.mjs"), `
    import { models } from ${JSON.stringify(new URL("./catalog.mjs", import.meta.url).href)};
    import { createServer } from "node:net";
    import { once } from "node:events";
    const sockets = [];
    for (const model of models.values()) {
      const probe = createServer().listen(0, "127.0.0.1");
      sockets.push(probe);
      await once(probe, "listening");
      model.port = probe.address().port;
    }
    for (const probe of sockets) probe.close();
  `);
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
  rmSync(join(home, "chats"), { force: true });
  rmSync(join(home, "kfd"), { force: true });
  rmSync(join(home, "slow"), { force: true });
  rmSync(join(home, "proc/4242"), { force: true, recursive: true });
  rmSync(join(home, "routeerror-seen"), { force: true });
  rmSync(join(home, "broke"), { force: true });
  rmSync(join(home, "said"), { force: true });
  rmSync(join(home, "pieces"), { force: true });
  rmSync(join(home, "metrics"), { force: true });
  rmSync(join(home, "hold"), { force: true });
  for (const name of readdirSync(home)) {
    if (name.startsWith("loaded-") || name.startsWith("metrics-")) rmSync(join(home, name), { force: true });
  }
});

afterAll(() => rmSync(home, { recursive: true, force: true }));

test("Ein gescheiterter Start nennt im Chat und im Journal den Grund von Loom", async () => {
  await start("abort");
  const answer = await ask("gemma-4-12b");
  expect(answer.status).toBe(507);
  expect(message(answer)).toContain("model load failed");
  expect(journal).toContain("evo loom gemma-4-12b error: model load failed");
  expect(journal).toContain("evo refuse gemma-4-12b Start fehlgeschlagen");
});

test("Der Pool antwortet nur dem Katalogmodell und setzt die gemessene Denkstufe", async () => {
  await start("serve");
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  expect(echo.body.model).toBe(catalog.get("gemma-4-12b").servedId);
  expect(echo.body.chat_template_kwargs).toEqual({ enable_thinking: false });
  expect(echo.key).toBeNull();
  const muse = JSON.parse((await ask("muse-glimmer-1.5-30b-uncensored", "/", { reasoning_effort: "high" })).text);
  expect(muse.body.model).toBe(catalog.get("muse-glimmer-1.5-30b-uncensored").servedId);
  expect(muse.body.reasoning_effort).toBe("low");
});

test("Ein nicht im Katalog stehendes Modell startet nichts", async () => {
  await start("serve");
  const answer = await ask("ministral-3-14b");
  expect(answer.status).toBe(507);
  expect(message(answer)).toContain("Unbekanntes Evo-Modell");
  expect(journal).not.toContain("evo start");
});

test("Vorwärmen streamt die Phasen und bestätigt erst nach dem Probelauf", async () => {
  await start("serve");
  const model = "nemochonk-nano-95b-a7b";
  const events = await warmEvents(model);
  expect(events).toEqual([
    { line: "Warte auf die Speicherprüfung" },
    { line: "Prüfe Grafikspeicher und laufende Modelle" },
    { seconds: catalog.get(model).seconds },
    { line: "Lädt das Modell" },
    { line: "Probelauf" },
    { ready: true },
  ]);
  // Der Probelauf ist die einzige Anfrage an das Modell, eine Ausgabe lang, mit der
  // gemessenen Denkstufe — seine Antwort gehört nicht in den Strom.
  const proof = chats();
  expect(proof).toHaveLength(1);
  expect(proof[0]).toMatchObject({
    model: catalog.get(model).servedId,
    max_tokens: 1,
    reasoning_effort: "low",
  });
});

test("Neben Halogen startet kein Modell, auch wo der Grafikspeicher reichte", async () => {
  // 25.12.2026: Halogen lief, 30 GiB waren frei. Muse passte zahlenmäßig — aber
  // Halogen kam neben ihm 150 s lang nicht zum ersten Textstück (allein: 0,2 s).
  free(30.05);
  mkdirSync(join(home, "proc/4242"), { recursive: true });
  writeFileSync(join(home, "proc/4242/comm"), "flash_serve\n");
  await start("serve");
  for (const model of ["qwen4-35b", "muse-glimmer-1.5-30b-uncensored"]) {
    const answer = await ask(model);
    expect(answer.status).toBe(507);
    expect(message(answer)).toBe(
      `Evo: ${catalog.get(model).label} startet erst, wenn Halogen angehalten ist: Es braucht die Maschine allein.`,
    );
  }
  // HTTP-Antwort und stderr laufen über getrennte Kanäle.
  await expect.poll(() => journal.match(/evo refuse/g)).toHaveLength(2);
  expect(journal).not.toContain("evo start");

  // Hält die Brücke Halogen an, startet dasselbe Modell.
  rmSync(join(home, "proc/4242"), { recursive: true });
  const echo = JSON.parse((await ask("muse-glimmer-1.5-30b-uncensored")).text);
  expect(echo.body.model).toBe(catalog.get("muse-glimmer-1.5-30b-uncensored").servedId);
});

test("Die Ablehnung nennt, was ohne die unbenutzten eigenen Modelle frei wäre", async () => {
  free(50);
  await start("serve");
  await warmEvents("gemma-4-12b");
  const answer = await ask("nemochonk-nano-95b-a7b");
  expect(answer.status).toBe(507);
  expect(message(answer)).toBe(
    "Evo: Zu wenig Grafikspeicher für NemoChonk Nano 95B: braucht ca. 54 GiB, frei sind 28 GiB (50 GiB ohne Gemma 4 12B). Andere Programme belegen den Rest. Andere Programme auf dem Evo beenden oder Qwen4 35B A3B, Muse Glimmer 1.5 30B und Inkling 2 Mini wählen. Gemma 4 12B wurde zuletzt benutzt und bleibt geladen: Wechsel über den Modell-Dropdown.",
  );
  // Gemma bleibt geladen: Für NemoChonk bringt das Entladen nichts.
  expect(journal).not.toContain("evo stop gemma-4-12b");
});

test("Dasselbe Speicher reicht für ein kleineres Modell, das dann antwortet", async () => {
  free(30);
  await start("serve");
  const echo = JSON.parse((await ask("muse-glimmer-1.5-30b-uncensored")).text);
  expect(echo.body.model).toBe(catalog.get("muse-glimmer-1.5-30b-uncensored").servedId);
  expect(journal).not.toContain("evo refuse");
});

test("Für ein größeres Modell weicht ein unbenutztes, ein beschäftigtes nicht", async () => {
  free(60);
  await start("serve");
  await warmEvents("gemma-4-12b");
  // Gemma belegt 21,6 GiB von 60: Qwen4 (46) passt daneben nicht.
  writeFileSync(join(home, "slow"), "4000");
  const pending = ask("gemma-4-12b").catch((e) => ({ error: e }));
  await expect.poll(() => chats().length).toBe(2);
  const refused = await ask("qwen4-35b");
  expect((await warmEvents("qwen4-35b")).at(-1)).toMatchObject({ busy: true });
  expect(refused.status).toBe(507);
  expect(message(refused)).toMatch(
    /^Evo: Zu wenig Grafikspeicher für Qwen4 35B A3B: braucht ca\. 46 GiB, frei sind 38 GiB\. Gemma 4 12B ist noch in Gebrauch und andere Programme belegen den Rest\. Andere Programme auf dem Evo beenden oder Muse Glimmer 1\.5 30B wählen\.$/,
  );
  expect(journal).not.toContain("evo stop gemma-4-12b");
  expect(JSON.parse((await pending).text).body.model).toBe(catalog.get("gemma-4-12b").servedId);
  // Unbenutzt, aber zuletzt benutzt: Eine Chat-Anfrage verdrängt es nicht —
  // der Wechsel läuft über /warm (Mensch oder Dropdown).
  const refusedChat = await ask("qwen4-35b");
  expect(refusedChat.status).toBe(507);
  expect(message(refusedChat)).toMatch(/Gemma 4 12B wurde zuletzt benutzt und bleibt geladen/);
  expect(journal).not.toContain("evo stop gemma-4-12b");
  await warmEvents("qwen4-35b");
  const loaded = JSON.parse((await ask("qwen4-35b")).text);
  expect(loaded.body.model).toBe(catalog.get("qwen4-35b").servedId);
  expect(journal).toContain("evo stop gemma-4-12b");
  expect(journal.indexOf("evo stop gemma-4-12b")).toBeLessThan(journal.indexOf("evo start qwen4-35b"));
});

test("Für Halogen weichen alle unbenutzten Modelle, beschäftigte nennt der Pool", async () => {
  await start("serve");
  await warmEvents("gemma-4-12b");
  await warmEvents("muse-glimmer-1.5-30b-uncensored");
  writeFileSync(join(home, "slow"), "4000");
  const pending = ["gemma-4-12b", "muse-glimmer-1.5-30b-uncensored"].map((id) =>
    ask(id).catch((e) => ({ error: e })),
  );
  await expect.poll(() => chats().length).toBe(4);
  const refused = await ask("gemma-4-12b", "/evict");
  expect(refused.status).toBe(507);
  expect(message(refused)).toBe(
    "Evo: Gemma 4 12B und Muse Glimmer 1.5 30B sind noch in Gebrauch.",
  );
  await Promise.all(pending);
  const answer = await ask("gemma-4-12b", "/evict");
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.text)).toEqual({
    stopped: ["gemma-4-12b", "muse-glimmer-1.5-30b-uncensored"],
  });
  expect(journal.match(/evo stop/g)).toHaveLength(2);
});

test("Wer den Grafikspeicher außerhalb des Pools hält, sagt der Pool auf Anfrage", async () => {
  mkdirSync(join(home, "proc/4242"), { recursive: true });
  await start("serve");
  expect(JSON.parse((await ask("qwen4-35b", "/holders")).text)).toEqual({ holders: [] });
  writeFileSync(join(home, "proc/4242/comm"), "flash_serve\n");
  expect(JSON.parse((await ask("qwen4-35b", "/holders")).text)).toEqual({
    holders: ["Halogen"],
  });
});

test("Ein Probelauf ohne Grafikspeicher meldet die Ursache und räumt das Modell ab", async () => {
  await start("loadfail");
  const events = await warmEvents("qwen4-35b");
  expect(events.at(-1).error).toMatch(
    /^Evo: Qwen4 35B A3B konnte nicht geladen werden: loom-serve bekam zu wenig Grafikspeicher \(Planwert 46 GiB, frei waren 200 GiB bei der Prüfung\)\. Andere Programme auf dem Evo beenden und es erneut versuchen\.$/,
  );
  expect(events.some((event) => "ready" in event)).toBe(false);
  expect(journal).toContain("evo stop qwen4-35b");
  expect(journal).toContain("evo refuse qwen4-35b Qwen4 35B A3B konnte nicht geladen werden");
});

test("Eine gescheiterte Registrierung meldet der Pool sofort statt nach 120 s", async () => {
  await start("oom");
  const began = Date.now();
  const answer = await ask("gemma-4-12b");
  expect(Date.now() - began).toBeLessThan(5000);
  expect(answer.status).toBe(507);
  expect(message(answer)).toContain("konnte nicht geladen werden: loom-serve bekam zu wenig Grafikspeicher");
});

test("Ein Worker ohne Modellroute fliegt aus dem Pool", async () => {
  await start("routeerror");
  const first = await ask("inkling-2-mini");
  expect(first.status).toBe(507);
  expect(message(first)).toBe(
    "Evo: Inkling 2 Mini ist ausgefallen: model is unavailable; inspect /v1/status",
  );
  await expect.poll(() => journal).toContain("evo stop inkling-2-mini");
  const second = await ask("inkling-2-mini");
  expect(JSON.parse(second.text).body.model).toBe(
    catalog.get("inkling-2-mini").servedId,
  );
  expect(journal.match(/evo start inkling-2-mini/g)).toHaveLength(2);
});

// Wie `ask`, nur dass auch eine abgeschnittene Antwort gilt: was ankam, ist das Ergebnis.
function askCut(model) {
  return new Promise((resolve) => {
    let text = "";
    let status = 0;
    const done = () => resolve({ status, text });
    const req = request({ socketPath: socket, path: "/", method: "POST", headers: { "content-type": "application/json" } }, (res) => {
      status = res.statusCode ?? 0;
      res.setEncoding("utf8");
      res.on("data", (part) => (text += part));
      res.on("end", done);
      res.on("close", done);
      res.on("error", done);
    });
    req.on("error", done);
    req.end(JSON.stringify({ model, messages: [] }));
  });
}
const realChats = () => chats().filter((chat) => chat.max_tokens !== 1);

test("Bricht die Antwort ab, bevor etwas weiterging, lädt der Pool das Modell neu und wiederholt die Anfrage", async () => {
  await start("breakonce");
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  // Der Mensch merkt nichts: eine ganze Antwort, mit Schluss.
  expect(echo.body.model).toBe(catalog.get("gemma-4-12b").servedId);
  expect(echo.choices).toEqual([{ finish_reason: "stop" }]);
  expect(journal).toContain("evo abort gemma-4-12b der Grafikprozessor-Treiber meldete einen Fehler");
  expect(journal.indexOf("evo stop gemma-4-12b")).toBeLessThan(journal.lastIndexOf("evo start gemma-4-12b"));
  expect(journal.match(/evo start gemma-4-12b/g)).toHaveLength(2);
  // Dieselbe Anfrage zweimal, in beiden Workern je ein Probelauf davor.
  expect(realChats()).toHaveLength(2);
  expect(realChats()[1]).toEqual(realChats()[0]);
  expect(chats().filter((chat) => chat.max_tokens === 1)).toHaveLength(2);
});

test("Was schon weitergeleitet wurde, wiederholt der Pool nicht — das ausgefallene Modell fliegt trotzdem raus", async () => {
  await start("breakafter");
  const cut = await askCut("gemma-4-12b");
  expect(cut.status).toBe(200);
  expect(cut.text).toContain("Stück");
  expect(cut.text).not.toContain("finish_reason\":\"stop");
  await expect.poll(() => journal).toContain("evo abort gemma-4-12b");
  await expect.poll(() => journal).toContain("evo stop gemma-4-12b");
  expect(realChats()).toHaveLength(1);
  // Der nächste Prompt trifft kein totes Modell: Es lädt neu und antwortet.
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  expect(echo.choices).toEqual([{ finish_reason: "stop" }]);
  expect(journal.match(/evo start gemma-4-12b/g)).toHaveLength(2);
});

test("Bricht die Antwort auch nach dem Neuladen ab, nennt der Pool den Grund und wiederholt nicht weiter", async () => {
  await start("breakalways");
  const answer = await ask("gemma-4-12b");
  expect(answer.status).toBe(507);
  expect(answer.text).not.toContain("Stück");
  expect(message(answer)).toBe(
    "Evo: Gemma 4 12B ist mitten in der Antwort ausgefallen (der Grafikprozessor-Treiber meldete einen Fehler), auch nach dem Neuladen. Erneut senden oder ein anderes Modell wählen.",
  );
  expect(journal.match(/evo stop gemma-4-12b/g)).toHaveLength(2);
  expect(realChats()).toHaveLength(2);
});

test("Steht „data: [DONE]“ im Text des Modells, gilt das nicht als Schluss", async () => {
  await start("donetext");
  const cut = await askCut("gemma-4-12b");
  expect(cut.text).toContain("sieht aus wie data: [DONE]");
  await expect.poll(() => journal).toContain("evo abort gemma-4-12b");
  await expect.poll(() => journal).toContain("evo stop gemma-4-12b");
  expect(realChats()).toHaveLength(1);
});

test("Einen Werkzeugnamen mit Namensraum („bash.bash“) löst der Pool an der Werkzeugliste der Anfrage auf", async () => {
  await start("namespace");
  const model = "gemma-4-12b";
  const tools = ["bash", "read", "web.search"].map((name) => ({
    type: "function",
    function: { name, parameters: { type: "object" } },
  }));
  const names = (text) => [...text.matchAll(/"function":\{"name":"([^"]+)"/g)].map((m) => m[1]);
  const stream = await ask(model, "/", { stream: true, tools });
  expect(stream.status).toBe(200);
  // `bash.bash` wird `bash`. Was die Anfrage so führt (`read`, `web.search`) und was kein Ende in
  // ihrer Liste hat (`foo.bar`), kommt unverändert an.
  expect(names(stream.text)).toEqual(["bash", "read", "foo.bar", "web.search"]);
  // „[DONE]“ im Text bleibt ein Stück wie jedes andere; der Schluss kommt ganz.
  expect(stream.text).toContain('"content":"data: [DONE] steht im Text"');
  expect(stream.text.trimEnd().endsWith("data: [DONE]")).toBe(true);
  // Ein Körper ohne Strom endet ohne Zeilenende.
  const whole = await ask(model, "/", { stream: false, tools });
  expect(JSON.parse(whole.text).choices[0].message.tool_calls.map((c) => c.function.name)).toEqual(["bash", "foo.bar"]);
  // Führt die Anfrage das Werkzeug nicht, bleibt der Name: der Harness meldet ihn weiter als unbekannt.
  const stranger = await ask(model, "/", { stream: true, tools: [] });
  expect(names(stranger.text)).toEqual(["bash.bash", "read", "foo.bar", "web.search"]);
  expect(journal.match(/evo rename gemma-4-12b .+/g)).toEqual([
    "evo rename gemma-4-12b bash.bash -> bash",
    "evo rename gemma-4-12b bash.bash -> bash",
  ]);
});

test("Die Ursache liest der Pool erst nach dem Stopp — loom-serve sagt sie mit seinem Ende", async () => {
  await start("lateline");
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  expect(echo.choices).toEqual([{ finish_reason: "stop" }]);
  expect(journal).toContain("evo abort gemma-4-12b der Grafikprozessor-Treiber meldete einen Fehler");
  expect(journal).not.toContain("loom-serve meldete: nichts");
});

test("Geht der Mensch während der Antwort, bleibt das Modell im Pool", async () => {
  await start("serve");
  writeFileSync(join(home, "slow"), "4000");
  const leaving = new Promise((resolve) => {
    const req = request({ socketPath: socket, path: "/", method: "POST", headers: { "content-type": "application/json" } });
    req.on("error", () => resolve());
    req.end(JSON.stringify({ model: "gemma-4-12b", messages: [] }));
    req.on("socket", () => resolve(req));
  });
  const req = await leaving;
  await expect.poll(() => realChats().length, { timeout: 10_000 }).toBe(1);
  const closed = new Promise((resolve) => req.on("close", resolve));
  req.destroy();
  await closed;
  // Dieselbe Anfrage danach: dasselbe geladene Modell, kein Abbruch im Journal.
  const echo = JSON.parse((await ask("gemma-4-12b")).text);
  expect(echo.choices).toEqual([{ finish_reason: "stop" }]);
  expect(journal.match(/evo start gemma-4-12b/g)).toHaveLength(1);
  expect(journal).not.toContain("evo abort");
  expect(journal).not.toContain("evo stop");
});

test("Schätzung nutzt den letzten bestätigten Start desselben Modells", async () => {
  await start("serve");
  const model = "gemma-4-12b";
  expect((await warmEvents(model)).find((event) => "seconds" in event)).toEqual({
    seconds: catalog.get(model).seconds,
  });
  expect((await warmEvents(model)).some((event) => "seconds" in event)).toBe(false);
  const ms = Number(journal.match(/evo ready gemma-4-12b (\d+) ms/)[1]);
  process.kill(Number(journal.match(/evo start \S+ pid (\d+)/)[1]), "SIGTERM");
  await expect
    .poll(async () => (await warmEvents(model)).find((event) => "seconds" in event), { timeout: 10_000 })
    .toEqual({ seconds: Math.ceil(ms / 1000) });
});

test("Eine defekte zweite Antwort stoppt keine laufende erste Antwort", async () => {
  await start("parallel");
  await warmEvents("gemma-4-12b");
  writeFileSync(join(home, "slow"), "1200");
  const pending = ask("gemma-4-12b").catch(() => null);
  await expect.poll(() => chats().length).toBe(2);
  const broken = await ask("gemma-4-12b", "/", { stream: true });
  expect(broken.status).toBe(507);
  expect(journal).not.toContain("evo stop gemma-4-12b");
  expect((await pending)?.status).toBe(200);
  await expect.poll(() => journal).toContain("evo stop gemma-4-12b");
});

// EPIC-P131 T131.5 (ADR-0184 §6): Stromzähler, Metrik-Leser und die Tafel des Pools. Der Takt der
// Metrik-Lesung ist hier 200 ms (Last) und 400 ms (Leerlauf) statt 1 s / 10 s — die Logik ist dieselbe.
const TAKT = { EVO_METRIK_MS: "200", EVO_METRIK_LEERLAUF_MS: "400" };
const FIXTURE = readFileSync(new URL("./fixtures/loom-serve-metrics.txt", import.meta.url), "utf8");
const modell = async (id) => JSON.parse((await status("/status/" + id)).text).modell;
const zeile = async (id) => JSON.parse((await status()).text).modelle.find((m) => m.id === id);

test("Tafel: /status listet jeden Katalogeintrag — ungeladen heißt verfügbar, nichts gemeldet ist null", async () => {
  await start("usage", TAKT);
  const liste = JSON.parse((await status()).text);
  expect(liste.modelle.map((m) => m.id)).toEqual([...catalog.keys()]);
  expect(liste.modelle.every((m) => m.zustand === "verfügbar" && m.live === null && m.grund === null && m.laufend === null)).toBe(true);
  expect(liste.modelle.every((m) => m.giB?.belegt === null && m.giB.plan === catalog.get(m.id).limit), "Planwert auch ungeladen (P118 §3.1)").toBe(true);
  expect(liste.alterS).toBe(0);
  expect(liste.erzeugt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect((await status("/status/nicht-im-katalog")).status).toBe(404);
});

test("Tafel: während „lädt“ ist der belegte Speicher null — gemessen wird nach dem Laden (BUG-0521)", async () => {
  await start("usage", TAKT);
  writeFileSync(join(home, "holdprove"), "");
  const warmen = ask("gemma-4-12b", "/warm");
  await bis(async () => ((await zeile("gemma-4-12b")).zustand === "lädt" ? true : undefined));
  const ladend = await zeile("gemma-4-12b");
  expect(ladend.giB, "0 wäre eine Messung, die noch nicht stattfand (ADR-0023: null ist „—“, nie 0)").toEqual({ belegt: null, plan: 24 });
  expect(ladend.live).toBeNull();
  expect(ladend.laufend).toBeNull();
  expect(ladend.seit).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  rmSync(join(home, "holdprove"));
  expect((await warmen).status).toBe(200);
  const d = await modell("gemma-4-12b");
  expect(d.zustand).toBe("aktiv");
  expect(d.giB.belegt).toEqual(expect.any(Number));
  expect(d.giB.belegt).toBeGreaterThan(0);
});

test("Stromzähler: eine Antwort hinterlässt ihre Zeile im Detail; prove() beantwortet usage_strom mit ja", async () => {
  await start("usage", TAKT);
  writeFileSync(join(home, "slow"), "40");
  expect((await ask("gemma-4-12b", "/warm")).status).toBe(200);
  const answer = await ask("gemma-4-12b", "/", { stream: true, max_tokens: 20 });
  expect(answer.status).toBe(200);
  expect(answer.text).toContain("Stück 4");
  const d = await modell("gemma-4-12b");
  expect(d.zustand).toBe("aktiv");
  expect(d.giB).toEqual({ belegt: expect.any(Number), plan: 24 });
  expect(d.sonde.usageStrom).toBe("ja");
  expect(d.sonde.health).toEqual({ status: 200, form: "json" });
  expect(d.laufend).toBeNull();
  expect(d.antworten.length).toBe(1);
  expect(d.antworten[0]).toMatchObject({ stuecke: 5, finish: "stop", ausgabeToken: 5, eingabeToken: 120 }, "Token der Engine je Antwort — die Anfrage des Klienten fragte nicht nach usage");
  expect((await chats()).filter((c) => c.max_tokens !== 1).at(-1).stream_options).toEqual({ include_usage: true }, "der Pool speist die Option ein, weil prove() sie belegt hat");
  expect(answer.text, "der usage-Schluss bleibt den Werkzeugen vorenthalten").not.toContain('"usage"');
  expect(d.antworten[0].erstesNachS).toBeGreaterThan(0.03);
  expect(d.antworten[0].erstesNachS).toBeLessThan(0.5);
  expect(d.antworten[0].dauerS).toBeGreaterThan(0.2);
  expect(d.letzt).toBe(d.antworten[0].at);
});

test("prove() ohne usage: lehnt die Engine stream_options ab, bleibt der Strom ohne sie — usage_strom nein", async () => {
  await start("nousage", TAKT);
  expect((await warmEvents("gemma-4-12b")).at(-1)).toEqual({ ready: true });
  expect((await modell("gemma-4-12b")).sonde.usageStrom).toBe("nein");
  const proben = chats().filter((c) => c.max_tokens === 1);
  expect(proben.length).toBe(2);
  expect(proben[0].stream_options).toEqual({ include_usage: true });
  expect(proben[1].stream_options).toBeUndefined();
  expect(proben[1].stream).toBe(true);
});

test("Metrik-Leser: Zähler, Live-Werte, Verteilungen und KV-Pool der echten Exposition stehen im Detail; die Rate ist das Delta", async () => {
  // Jede Lesung im Abstand von 400 ms: Unter 0,3 s gibt es keine Rate, und eine Lesung nach 200 ms
  // verbrauchte den neuen Zählerstand, ohne dass er je als Rate erschien (rund jeder zweite Lauf rot).
  await start("usage", { EVO_METRIK_MS: "400", EVO_METRIK_LEERLAUF_MS: "400" });
  exponieren(FIXTURE);
  await ask("gemma-4-12b", "/warm");
  const d = await bis(async () => {
    const m = await modell("gemma-4-12b");
    return m.zaehler?.ausgabeToken === 6996 ? m : null;
  });
  expect(d.zaehler).toEqual({ anfragen: 19, abgeschlossen: 18, abgelehnt: 0, fehlgeschlagen: 0, eingabeToken: 122035, ausgabeToken: 6996 });
  expect(d.live).toMatchObject({ aktiv: 1, phase: "execute", alterAktivS: 11.2133154, wartende: 0 });
  expect(d.histogramm).toEqual({ erstesS: { anzahl: 18, summeS: 257.213021 }, dauerS: { anzahl: 18, summeS: 412.887703 } });
  expect(d.kv).toEqual({ residentToken: 52608, kapazitaetToken: 65536 });
  expect(d.sonde.metrics).toEqual({ status: 200, form: "prometheus" });
  // Die Engine zählt weiter: 52 Token mehr bei der nächsten Lesung (400 ms Leerlauf-Takt) — die Rate folgt.
  exponieren(FIXTURE.replace("_output_tokens_total{model=\"meta-models/Muse-Glimmer-1.5-30B\",kind=\"text\",incarnation=\"1\"} 6996", "_output_tokens_total{model=\"meta-models/Muse-Glimmer-1.5-30B\",kind=\"text\",incarnation=\"1\"} 7048"));
  // 0 heißt „seit der letzten Lesung nichts Neues“; gewartet wird auf die Lesung mit dem neuen Zähler.
  const rate = await bis(async () => (await modell("gemma-4-12b")).live?.tempoTokS || null);
  expect(rate).toBeGreaterThan(40);
  expect(rate).toBeLessThan(200);
  expect((await zeile("gemma-4-12b")).live.tempoTokS).toBe(rate);
});

test("Ausfall mitten in der Antwort: gesperrt mit Grund, Uhrzeit und Wortlaut — und einen Abstand lang (AC-P131-8)", async () => {
  await start("breakalways", TAKT);
  await ask("gemma-4-12b", "/warm");
  const answer = await ask("gemma-4-12b", "/", { stream: true });
  expect(answer.status).toBe(507);
  expect(message(answer)).toContain("mitten in der Antwort ausgefallen");
  const m = await zeile("gemma-4-12b");
  expect(m.zustand).toBe("gesperrt");
  expect(m.grund).toBe("abgestuerzt");
  expect(m.seit).toMatch(/^\d{4}-/);
  expect(m.live).toBeNull();
  expect((await modell("gemma-4-12b")).wortlaut).toMatch(/Grafikprozessor-Treiber/);
  await delay(1000);
  expect((await zeile("gemma-4-12b")).zustand).toBe("gesperrt", "die Sperre überlebt mehrere Lesetakte");
});

test("Zwei Antworten parallel: die Tafel zählt beide als laufend, die Zeilen kommen je Antwort", async () => {
  await start("usage", TAKT);
  writeFileSync(join(home, "slow"), "20");
  writeFileSync(join(home, "pieces"), "3");
  await ask("gemma-4-12b", "/warm");
  exponieren(FIXTURE.replace("_active_requests{model=\"meta-models/Muse-Glimmer-1.5-30B\",kind=\"text\",incarnation=\"1\"} 1", "_active_requests{model=\"meta-models/Muse-Glimmer-1.5-30B\",kind=\"text\",incarnation=\"1\"} 2"));
  writeFileSync(join(home, "hold"), "");
  const a = ask("gemma-4-12b", "/", { stream: true, max_tokens: 9 });
  const b = ask("gemma-4-12b", "/", { stream: true, max_tokens: 9 });
  // Beides abwarten: die sechs Stücke (Stromweg) und die erste Lesung der Engine (Live-Werte) — sie kommt
  // erst mit dem nächsten Takt, bis dahin ist `live` ehrlich null.
  const laufend = await bis(async () => {
    const m = await zeile("gemma-4-12b");
    return m.laufend && m.laufend.stuecke === 6 && m.live?.aktiv === 2 ? m : null;
  });
  expect(laufend.laufend.stuecke).toBe(6);
  expect(laufend.laufend.erstesNachS).toBeGreaterThan(0);
  expect(laufend.laufend.seitS).toBeGreaterThanOrEqual(laufend.laufend.erstesNachS);
  expect(laufend.live.aktiv).toBe(2);
  rmSync(join(home, "hold"));
  expect((await a).status).toBe(200);
  expect((await b).status).toBe(200);
  const d = await modell("gemma-4-12b");
  expect(d.laufend).toBeNull();
  expect(d.antworten.length).toBe(2);
  expect(d.antworten.every((z) => z.stuecke === 3 && z.finish === "stop")).toBe(true);
  expect(new Set(d.antworten.map((z) => z.id)).size).toBe(2);
});

/** Eine Stromanfrage mit Zeit bis zum ersten Stück und Gesamtzeit — für den Vergleich mit und ohne Zähler. */
function strom(modell) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const req = request({ socketPath: socket, path: "/", method: "POST", headers: { "content-type": "application/json" } }, (res) => {
      let text = "";
      let erstes = null;
      res.setEncoding("utf8");
      res.on("data", (part) => {
        erstes ??= Date.now();
        text += part;
      });
      // Stücke zählen über den ganzen Text: Ein Netzpaket kann mitten in einem Stück enden.
      res.on("end", () => resolve({ status: res.statusCode, stuecke: (text.match(/Stück \d+/g) ?? []).length, erstes: erstes - t0, gesamt: Date.now() - t0 }));
    });
    req.on("error", reject);
    req.end(JSON.stringify({ model: modell, messages: [], stream: true, max_tokens: 9999 }));
  });
}

test("Durchsatz mit und ohne Zähler (AC-P131-7): erstes Stück und Gesamtzeit innerhalb von 5 % oder 50 ms", async () => {
  // Messregel (Skill messlauf): erst ein Aufwärmlauf je Pool (Kaltstart des Prozesses ist kein Zähler), dann
  // je Pool zwei Messläufe; die Reihenfolge wechselt, damit der zuerst gestartete Pool nicht immer derselbe ist.
  const lauf = async (env) => {
    await start("usage", { ...TAKT, ...env });
    await ask("gemma-4-12b", "/warm");
    writeFileSync(join(home, "pieces"), "300");
    await strom("gemma-4-12b");
    writeFileSync(join(home, "pieces"), "3000");
    const r = [];
    for (let i = 0; i < 2; i++) {
      const x = await strom("gemma-4-12b");
      expect(x.status).toBe(200);
      expect(x.stuecke).toBe(3000);
      r.push(x);
    }
    return r;
  };
  const mit = [...(await lauf({})), ...(await lauf({}))];
  const ohne = [...(await lauf({ EVO_OHNE_ZAEHLER: "1" })), ...(await lauf({ EVO_OHNE_ZAEHLER: "1" }))];
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const erstes = { mit: median(mit.map((x) => x.erstes)), ohne: median(ohne.map((x) => x.erstes)) };
  const gesamt = { mit: median(mit.map((x) => x.gesamt)), ohne: median(ohne.map((x) => x.gesamt)) };
  const schlupf = (x) => Math.max(x * 0.05, 50);
  console.log(`AC-P131-7 (Median je 4 Läufe) mit Zähler: erstes ${erstes.mit} ms, gesamt ${gesamt.mit} ms · ohne: ${erstes.ohne} ms, ${gesamt.ohne} ms · Streuung mit ${mit.map((x) => x.gesamt).join("/")} ohne ${ohne.map((x) => x.gesamt).join("/")}`);
  expect(Math.abs(erstes.mit - erstes.ohne)).toBeLessThanOrEqual(schlupf(erstes.ohne));
  expect(Math.abs(gesamt.mit - gesamt.ohne)).toBeLessThanOrEqual(schlupf(gesamt.ohne));
}, 60_000);
