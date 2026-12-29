import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { pipeline } from "node:stream/promises";
import { kfdAvailable, kfdHolders } from "./kfd.mjs";
import { plan } from "./pool.mjs";
import { toolNames } from "./toolname.mjs";

import { entry, models } from "./catalog.mjs";

// Was der Pool selbst ablehnt, beginnt mit „Evo: “ — so zeigt der Hub die Ursache
// statt eines Netzwerk- oder Providerfehlers. Mit 507, weil erneutes Senden nichts
// ändert: Pi wiederholt andere 5xx-Antworten viermal, jede mit einem Neustart.
class Refusal extends Error {
  constructor(text) {
    super("Evo: " + text);
    this.text = text;
  }
}

class Busy extends Refusal {}

const pool = new Map();
// Cold starts only. A cache hit or a failed load must not shorten the estimate.
const loadSeconds = new Map();
const base = (port) => "http://127.0.0.1:" + port;
// The service reads the real procfs and asks /dev/kfd; tests supply their own numbers.
const proc = process.env.PROCFS ?? "/proc";
const loomBin = process.env.LOOM_BIN ?? process.env.HOME + "/.local/bin/loom-serve";
// The measured runs from 2026-12-23 pinned every engine to this device line.
const device = "amdgpu://?completion_spin_ns=4294967295";
const GiB = 2 ** 30;
// systemd keeps stderr: this is the only place a start, a stop or a loader
// error becomes visible.
const log = (event, id, text) =>
  process.stderr.write(
    `${new Date().toISOString()} evo ${event} ${id}${text ? " " + text : ""}\n`,
  );
const label = (id) => entry(id)?.label ?? id;
const list = (names) =>
  names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " und " + names.at(-1);

// Frei ist, was der Kernel noch vergibt — über alle Programme hinweg. Sagt er
// nichts, plant der Pool nicht.
function freeMemory() {
  const gib = kfdAvailable() / GiB;
  if (!Number.isFinite(gib))
    throw new Refusal(
      "Der freie Grafikspeicher auf dem Evo ist nicht ablesbar (python3 und /dev/kfd prüfen).",
    );
  return gib;
}
const ramAvailable = () =>
  Number(readFileSync(proc + "/meminfo", "utf8").match(/^MemAvailable:\s+(\d+)/m)?.[1]) / 1048576;

// Wer den Rest hält, sagt der Kernel nicht: /dev/kfd nennt die Zahl, nicht das
// Programm. Bekannte Konkurrenten stehen im Katalog, die Modelle des Pools kennt er.
const stopAdvice = (rivals) =>
  rivals.length
    ? `${rivals.join(" und ")} beenden`
    : "andere Programme auf dem Evo beenden";
const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
function tooLittle(id, cfg, free, protectRecent = false) {
  const busy = [...pool.values()].filter((w) => w.busy).map((w) => label(w.id));
  const idle = [...pool.values()].filter((w) => !w.busy);
  // Chat-Anfragen dürfen das zuletzt benutzte Modell nicht verdrängen: Der Satz
  // sagt, dass der Wechsel über den Dropdown-Pfad (/warm) läuft.
  const recent = protectRecent ? idle.sort((a, b) => (a.last ?? 0) - (b.last ?? 0)).at(-1) : undefined;
  const blockers = [
    ...busy.map((name) => `${name} ${busy.length === 1 ? "ist" : "sind"} noch in Gebrauch`),
    "andere Programme belegen den Rest",
  ];
  // Unbenutzte eigene Modelle weicht der Pool selbst; was dann frei wird, gehört in den Satz.
  const later = free + idle.reduce((sum, w) => sum + w.used, 0);
  const fits = [...models]
    .filter(([other, m]) => !pool.has(other) && m.limit <= later)
    .map(([other]) => label(other));
  const room = idle.length
    ? `${Math.round(free)} GiB (${Math.round(later)} GiB ohne ${list(idle.map((w) => label(w.id)))})`
    : `${Math.round(free)} GiB`;
  const way = fits.length ? `oder ${list(fits)} wählen` : "und es dann erneut versuchen";
  const keep = recent ? ` ${label(recent.id)} wurde zuletzt benutzt und bleibt geladen: Wechsel über den Modell-Dropdown.` : "";
  return `Zu wenig Grafikspeicher für ${label(id)}: braucht ca. ${cfg.limit} GiB, frei sind ${room}. ${capitalize(list(blockers))}. Andere Programme auf dem Evo beenden ${way}.${keep}`;
}

// Loom überlebt ein gescheitertes Laden nicht still: seine letzten Zeilen sagen,
// ob der Grafikspeicher reichte. Hat loom-serve den Grund selbst genannt, steht
// er im Satz; ohne Meldung bleibt nur der Versuch.
function failure(worker, cause = "") {
  if (worker.lines.some((line) => line.includes("RESOURCE_EXHAUSTED")))
    return `${label(worker.id)} konnte nicht geladen werden: loom-serve bekam zu wenig Grafikspeicher (Planwert ${worker.limit} GiB, frei waren ${Math.round(worker.free)} GiB bei der Prüfung). ${capitalize(stopAdvice(kfdHolders()))} und es erneut versuchen.`;
  if (cause) return `${label(worker.id)} ist ausgefallen: ${cause}`;
  const tail = worker.lines.slice(-2).join(" | ").slice(-300);
  return `Start fehlgeschlagen für ${label(worker.id)}: ${tail || "ohne Meldung von loom-serve"}`;
}

async function stop(worker) {
  if (worker.child.kill()) {
    log("stop", worker.id);
    const timer = setTimeout(() => worker.child.kill("SIGKILL"), 5000);
    await worker.done;
    clearTimeout(timer);
  }
}
// Serialize admissions through readiness, never the generations themselves.
let queue = Promise.resolve();
function exclusive(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}
// Eigenen, unbenutzten Modellen Platz nehmen, bis das neue Modell passt. Nach
// jedem Stopp misst der Pool neu: der Kernel rechnet erst dann frei.
async function makeRoom(id, cfg, report, explicit = false) {
  // Neben Halogen startet nichts, auch wenn der Grafikspeicher reichte: Am
  // 25.12.2026 kam neben Muse 150 s lang kein Textstück von Halogen (allein:
  // 0,2 s). Die Brücke hält es an und versucht es dann erneut.
  const alone = kfdHolders();
  if (alone.length)
    throw new Refusal(
      `${label(id)} startet erst, wenn ${list(alone)} angehalten ist: Es braucht die Maschine allein.`,
    );
  for (;;) {
    const free = freeMemory();
    const victims = plan(
      free,
      ramAvailable(),
      [...pool.values()],
      cfg.limit,
      readFileSync(proc + "/pressure/memory", "utf8"),
      { protectRecent: !explicit },
    );
    if (!victims) {
      const Failure = [...pool.values()].some((worker) => worker.busy) ? Busy : Refusal;
      throw new Failure(tooLittle(id, cfg, free, !explicit));
    }
    if (!victims.length) return free;
    for (const victim of victims) {
      report({ line: "Stopp: " + label(victim.id) });
      await stop(victim);
    }
  }
}
async function registration(worker) {
  const r = await globalThis
    .fetch(worker.url + "/v1/status", { signal: globalThis.AbortSignal.timeout(1500) })
    .catch(() => null);
  const status = r?.ok ? await r.json().catch(() => null) : null;
  return status?.data?.find((m) => m.id === worker.servedId)?.loom?.registration;
}
// /v1/models nennt ein Modell erst, wenn seine Gewichte geladen sind; /v1/status
// sagt außerdem, wenn die Registrierung gescheitert ist — dann nicht 120 s warten.
async function untilReady(worker) {
  for (let i = 0; i < 240 && pool.has(worker.id); i++) {
    await delay(500);
    const state = await registration(worker);
    if (state === "ready") return;
    if (state === "failed") throw new Refusal(failure(worker));
  }
  throw new Refusal(failure(worker));
}
// „Bereit“ heißt: Das Modell hat geantwortet. Erst die erste Anfrage legt bei
// festem Pool den Zustand an (Qwen4 35B: 16,5 GiB) — ohne Probelauf hieße „Bereit“
// nur „Gewichte geladen“, und der erste Prompt scheiterte.
async function prove(worker) {
  const ok = await globalThis
    .fetch(worker.url + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        shape(worker, {
          stream: false,
          max_tokens: 1,
          messages: [{ role: "user", content: "OK" }],
        }),
      ),
      signal: globalThis.AbortSignal.timeout(900000),
    })
    .then(
      async (r) => (r.ok ? void (await r.body?.cancel()) : undefined, r.ok),
      () => false,
    );
  if (ok) return;
  // loom-serve bricht bei gescheitertem Laden die Verbindung ab; seine Meldungen
  // kommen noch über die Pipe.
  await delay(300);
  throw new Refusal(failure(worker));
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

// Startet loom-serve und gibt den Worker erst frei, wenn das Modell geantwortet hat.
async function acquire(id, report = () => {}, explicit = false) {
  const cfg = models.get(id);
  const running = pool.get(id);
  if (running) {
    if (running.retiring) throw new Busy(`${label(id)} beendet noch laufende Antworten und wird danach neu geladen.`);
    running.busy++;
    return running;
  }
  const began = Date.now();
  try {
    const free = await makeRoom(id, cfg, report, explicit);
    report({ seconds: loadSeconds.get(id) ?? cfg.seconds });
    report({ line: "Lädt das Modell" });
    return await start(id, cfg, free, report, began);
  } catch (e) {
    // Die Ursache gehört ins Journal: im Chat steht sie danach als ein Satz.
    if (e instanceof Refusal) log("refuse", id, e.text);
    throw e;
  }
}
async function start(id, cfg, free, report, began) {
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
      lines.push(line);
      if (lines.length > 12) lines.shift();
      log("loom", id, line);
    }
  };
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (part) => feed("out", part));
  child.stderr.on("data", (part) => feed("err", part));
  const worker = { ...cfg, id, free, url: base(cfg.port), busy: 1, used: 0, lines, child };
  pool.set(id, worker);
  log("start", id, "pid " + child.pid);
  worker.done = once(child, "close")
    .catch(() => {})
    .finally(() => pool.delete(id));
  try {
    await untilReady(worker);
    report({ line: "Probelauf" });
    await prove(worker);
    // Was das Modell belegt, steht jetzt beim Kernel; sagt er es nicht, gilt der Planwert.
    const after = kfdAvailable() / GiB;
    worker.used = Number.isFinite(after) ? Math.max(0, free - after) : cfg.limit;
    const ms = Date.now() - began;
    loadSeconds.set(id, Math.ceil(ms / 1000));
    worker.last = Date.now();
    log("ready", id, ms + " ms, belegt " + worker.used.toFixed(1) + " GiB");
    return worker;
  } catch (e) {
    // Was scheitert, hält weder Port noch Speicher.
    await stop(worker);
    throw e;
  }
}

// Unbenutzte Modelle räumt der Pool nach 15 Minuten ein (EVO_IDLE_MS): Denkpausen
// und Wartezeiten auf den Menschen sollen das Modell nicht kosten. Ein Neustart
// lädt es dann über den Probelauf neu.
const idleMs = Number(process.env.EVO_IDLE_MS ?? 900000);
setInterval(
  () =>
    exclusive(async () => {
      for (const w of pool.values())
        if (!w.busy && Date.now() - w.last > idleMs) await stop(w);
    }),
  30000,
);

// Loom beendet jede Antwort mit einem Schluss: `finish_reason` mit Wert, im Strom danach
// [DONE]. Endet der Körper ohne ihn, ist das Modell mitten in der Antwort ausgefallen —
// am 26.12.2026 nach einem Grafikprozessor-Reset. Solche Antworten leitet der Pool nicht
// als ganze weiter. Eine Zeile ohne Ende wartet, bis sie ganz ist: So fällt der Schluss nie
// zwischen zwei Stücke, und der Werkzeugname einer Stromzeile ist immer ganz.
// `[DONE]` zählt nur am Zeilenanfang: Im Text des Modells ist es ein Stück wie jedes andere.
const finished = (text) => /"finish_reason"\s*:\s*"|^data:\s*\[DONE\]/m.test(text);
const decoder = new globalThis.TextDecoder();
// Nach einem Treiberfehler setzt der Kernel den Grafikprozessor zurück (26.12.2026: 10 s
// von der Meldung bis „GPU reset succeeded“). Früher geladen, trifft das Modell das halb
// zurückgesetzte Gerät. Die Dauer ist am Gerät nicht ausgelöst, nur an seinem Journal gelesen.
const resetMs = Number(process.env.EVO_RESET_MS ?? 15000);
// Was Loom über den Abbruch sagte: ein Fehler des Grafikprozessors oder seine letzten Zeilen.
const driverFailed = (worker) => worker.lines.some((line) => line.includes("driver_failure"));
const lostTo = (worker) =>
  driverFailed(worker)
    ? "der Grafikprozessor-Treiber meldete einen Fehler"
    : `loom-serve meldete: ${worker.lines.slice(-2).join(" | ").slice(-200) || "nichts"}`;

// Leitet eine Antwort des Modells weiter. `true`: erledigt — ganz, abgeschnitten oder der
// Mensch ist gegangen. `false`: sie brach ab, bevor etwas weiterging, und darf einmal
// wiederholt werden.
// Fehler einer einzelnen Anfrage dürfen laufende Antworten desselben Workers nicht beenden.
// Vor dem ersten await für neue Anfragen sperren, der letzte Nutzer räumt auf.
async function retire(worker) {
  worker.retiring = true;
  if (worker.busy > 1)
    throw new Refusal(`${label(worker.id)} hat eine Antwort abgebrochen. Andere Antworten laufen weiter. Danach erneut senden.`);
  await stop(worker);
}

async function relay(worker, j, res, gone, again) {
  const error = { reason: "" };
  const upstream = await globalThis
    .fetch(worker.url + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // `shape` stellt das Modell auf die Kennung der Engine um: Die Wiederholung braucht den Körper unversehrt.
      body: JSON.stringify(shape(worker, { ...j })),
      signal: globalThis.AbortSignal.any([globalThis.AbortSignal.timeout(900000), gone]),
    })
    .catch((e) => ((error.reason = e?.message), null));
  if (gone.aborted) return true;
  // Loom ends the connection while a model load fails and answers "unavailable"
  // forever after. Such a worker must not stay in the pool: name the cause,
  // then eject it so the next request starts fresh.
  if (!upstream || upstream.status >= 500) {
    const text = upstream ? await upstream.text() : "";
    let cause = "";
    try {
      cause = JSON.parse(text).error?.message ?? "";
    } catch {
      // kein JSON: dann sagt loom-serve nichts zum Grund
    }
    const lost = (await registration(worker)) === "failed" || text.includes("loom_route_error");
    if (!upstream && !lost) throw Error(`loom-serve antwortet nicht: ${error.reason}`);
    if (!upstream || lost) {
      await delay(300);
      await retire(worker);
      throw new Refusal(failure(worker, cause));
    }
    res.writeHead(upstream.status, { "Content-Type": "application/json" });
    return res.end(text);
  }
  if (upstream.status !== 200) {
    res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") });
    await pipeline(upstream.body, res);
    return true;
  }
  const names = toolNames(new Set((j.tools ?? []).map((t) => t.function?.name ?? t.name)));
  let sent = false;
  let whole = false;
  // Was ohne Zeilenende blieb, kommt mit dem Ende der Antwort: Ein Körper ohne Strom endet so.
  const close = () => {
    const last = names.push(decoder.decode()) + names.end();
    whole ||= finished(last);
    if (names.names.size) log("rename", worker.id, [...names.names].join(", "));
    if (!last) return;
    if (!sent) res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") });
    sent = true;
    res.write(last);
  };
  try {
    for await (const part of upstream.body) {
      const text = names.push(decoder.decode(part, { stream: true }));
      whole ||= finished(text);
      // Die Kopfzeilen gehen mit dem ersten Stück: Bricht die Antwort vorher ab, bleibt
      // der Grund eine Antwort mit Status statt eines einfachen Stromendes.
      if (!text) continue;
      if (!sent) res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") });
      sent = true;
      if (!res.write(text)) await once(res, "drain", { signal: gone });
    }
  } catch {
    // Bricht die Verbindung ab, fehlt der Rest — außer der Mensch ist gegangen.
    if (gone.aborted) return true;
  }
  close();
  if (gone.aborted) return true;
  if (whole) {
    res.end();
    return true;
  }
  // Was scheitert, hält weder Port noch Speicher: Der nächste Prompt trifft sonst ein
  // Modell, das nur noch „unavailable“ sagt. Loom sagt seine Ursache mit seinem Ende —
  // erst nach dem Stopp stehen die letzten Zeilen fest.
  await retire(worker);
  const cause = lostTo(worker);
  log("abort", worker.id, cause);
  if (!sent) {
    if (!again) throw new Refusal(`${label(worker.id)} ist mitten in der Antwort ausgefallen (${cause}), auch nach dem Neuladen. Erneut senden oder ein anderes Modell wählen.`);
    if (driverFailed(worker)) await delay(resetMs);
    return false;
  }
  res.end();
  return true;
}

const socket = process.env.RUNTIME_DIRECTORY + "/api.sock";
rmSync(socket, { force: true });
createServer(async (req, res) => {
  const warm = req.url === "/warm";
  const send = (event) => {
    if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event) + "\n");
  };
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) body += part;
    const j = JSON.parse(body);
    // Wer außerhalb des Pools den Grafikspeicher hält, weiß nur der Kernel; die
    // Brücke fragt danach, ob Halogen weichen muss.
    if (req.url === "/holders")
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ holders: kfdHolders() }));
    // Halogen braucht beim Start die Maschine allein: Da weicht alles Eigene,
    // was nicht mehr antwortet — mitten in einer Antwort hält ein Modell stand.
    if (req.url === "/evict") {
      const stopped = await exclusive(async () => {
        const busy = [...pool.values()].filter((w) => w.busy);
        if (busy.length)
          throw new Busy(
            `${list(busy.map((w) => label(w.id)))} ${busy.length === 1 ? "ist" : "sind"} noch in Gebrauch.`,
          );
        const ids = [...pool.keys()];
        for (const w of [...pool.values()]) await stop(w);
        return ids;
      });
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ stopped }));
    }
    if (!models.has(j.model))
      throw new Refusal(
        `Unbekanntes Evo-Modell „${String(j.model).slice(0, 100)}“: der Katalog auf dem Evo führt es nicht.`,
      );
    if (warm) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      send({ line: "Warte auf die Speicherprüfung" });
    }
    // Geht der Mensch (Fenster zu, Stopp), endet auch die Anfrage an das Modell.
    const leaving = new globalThis.AbortController();
    res.on("close", () => {
      if (!res.writableEnded) leaving.abort();
    });
    // Ein Versuch: Modell besorgen, die Antwort weiterleiten, das Modell freigeben.
    const attempt = async (again) => {
      const mine = await exclusive(() => {
        if (res.destroyed) return null;
        if (warm) send({ line: "Prüfe Grafikspeicher und laufende Modelle" });
        return acquire(j.model, warm ? send : undefined, warm);
      });
      if (!mine) return true;
      try {
        if (warm) {
          send({ ready: true });
          return await res.end();
        }
        return await relay(mine, j, res, leaving.signal, again);
      } finally {
        mine.busy--;
        mine.last = Date.now();
        if (!mine.busy && mine.retiring && pool.get(mine.id) === mine) {
          await exclusive(() => pool.get(mine.id) === mine && stop(mine));
        }
      }
    };
    // Bricht die Antwort ab, bevor der Mensch etwas bekam, zählt die Wiederholung als
    // dieselbe Anfrage: Modell neu laden, einmal noch.
    const first = await attempt(true);
    if (warm || first) return;
    await attempt(false);
  } catch (e) {
    if (warm && res.headersSent) {
      send({ error: e.message, ...(e instanceof Busy && { busy: true }) });
      return res.end();
    }
    if (!res.headersSent)
      res
        .writeHead(e instanceof Refusal ? 507 : 503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: { message: e.message, ...(e instanceof Busy && { busy: true }) } }));
    else res.destroy();
  }
}).listen(socket);
