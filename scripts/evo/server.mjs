import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { pipeline } from "node:stream/promises";
import { kfdAvailable, kfdHolders } from "./kfd.mjs";
import { plan } from "./pool.mjs";
import { toolNames } from "./toolname.mjs";
import { antwortZeile, ohneUsageSchluss, stromzaehler } from "./stromzaehler.mjs";
import { liesMetriken, metrikForm, tempoAus } from "./metriken.mjs";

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

// Der Grund-Schlüssel der Tafel (P118 §3.1, EPIC-P131): wenige, lokale Kategorien; der Satz der
// Engine steht gekürzt im Detail, nicht in der Zeile.
function grundVon(text) {
  if (/Grafikspeicher|RESOURCE_EXHAUSTED/.test(text)) return "speicherdruck";
  if (/konnte nicht geladen werden|Start fehlgeschlagen|ist ausgefallen/.test(text)) return "start_fehlgeschlagen";
  return "unbekannt";
}
const sperren = (id, grund, text) => {
  if (!gesperrt.has(id)) gesperrt.set(id, { grund, seit: iso(Date.now()), text: String(text ?? "").slice(0, 200) });
};

const pool = new Map();
// Cold starts only. A cache hit or a failed load must not shorten the estimate.
const loadSeconds = new Map();
// EPIC-P131 (ADR-0184): die Tafel. Was abgelehnt oder mitten in der Antwort ausgefallen ist, steht
// mit Grund und Uhrzeit hier, bis der nächste Start gelingt — die Seite zeigt sonst unter dem
// Namen des Modells die Werte der letzten Antwort, als liefen sie noch (PM131-3).
const gesperrt = new Map();
// Anfragen, die auf den Exklusiv-Slot vor dem Start warten (Zustand „wartet“).
const wartend = new Map();
// Messschalter für AC-P131-7 (Durchsatz mit und ohne Zähler); im Betrieb nie gesetzt.
const ohneZaehler = process.env.EVO_OHNE_ZAEHLER === "1";
const jsonType = { "Content-Type": "application/json" };
const runde = (v, n = 1) => (Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : null);
const iso = (ms) => new Date(ms).toISOString();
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
  // EPIC-P131 (ADR-0184 §4): der Probelauf ist zugleich die Frage `usage_strom` der Sonde — er läuft als
  // Strom mit `stream_options.include_usage` und liest nur, ob ein Schluss mit `usage` kommt. Lehnt die
  // Engine die Option ab (4xx), bleibt der Strom ohne sie; kann sie gar nicht strömen, der alte Körper.
  const send = (extra) =>
    globalThis
      .fetch(worker.url + "/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          shape(worker, {
            stream: true,
            max_tokens: 1,
            messages: [{ role: "user", content: "OK" }],
            ...extra,
          }),
        ),
        signal: globalThis.AbortSignal.timeout(900000),
      })
      .then(
        async (r) => ({ r, text: await leseStrom(r) }),
        () => ({ r: null, text: "" }),
      );
  let { r, text } = await send({ stream_options: { include_usage: true } });
  if (r && r.status >= 400 && r.status < 500) r = null;
  if (r?.ok) worker.sonde.usageStrom = /"usage"\s*:/.test(text) ? "ja" : "nein";
  else worker.sonde.usageStrom = await beweiseOhneStrom(worker, send);
  if (worker.sonde.usageStrom === "nein" || r?.ok) return;
  // loom-serve bricht bei gescheitertem Laden die Verbindung ab; seine Meldungen
  // kommen noch über die Pipe.
  await delay(300);
  throw new Refusal(failure(worker));
}
/** Liest einen Antwortkörper bis zu einer Obergrenze und bricht dann ab; nichts davon bleibt. */
async function leseStrom(r) {
  if (!r.body) return "";
  const reader = r.body.getReader();
  const decoder = new globalThis.TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > 65_536) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    // ein abgebrochener Körper ist ein Befund, kein Wurf — prove() entscheidet mit dem Status
  }
  return text;
}
/** Rückfall für Engines, die die Option ablehnen oder nicht strömen: der frühere Probelauf (Körper). */
async function beweiseOhneStrom(worker, send) {
  let { r, text } = await send({ stream_options: undefined });
  if (r?.ok) return /"usage"\s*:/.test(text) ? "ja" : "nein";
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
      async (res) => {
        if (!res.ok) return false;
        const koerper = await res.text().catch(() => "");
        worker.sonde.usageStrom = /"usage"\s*:/.test(koerper) ? "ja" : "nein";
        return true;
      },
      () => false,
    );
  if (!ok) return null;
  return worker.sonde.usageStrom;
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
    // Eine Ablehnung vor dem Start (zu wenig Grafikspeicher) sperrt das Modell in der Tafel, bis der
    // nächste Start gelingt; „Busy“ (eine andere Antwort läuft) tut das nicht.
    if (e instanceof Refusal && !(e instanceof Busy) && !pool.has(id)) sperren(id, grundVon(e.text), e.text);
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
  const worker = {
    ...cfg, id, free, url: base(cfg.port), busy: 1, used: 0, lines, child,
    // EPIC-P131: die Tafel je Modell (ADR-0184 §6, K7: flüchtig, aus der Prozesstabelle rekonstruierbar).
    bereit: false, startSeit: Date.now(), bereitSeit: null, letztesEnde: null,
    metrik: null, metrikPrev: null, tempoTokS: null, stillSeit: null,
    sonde: { metrics: null, health: null, usageStrom: "nicht_gefragt" },
    aktiv: new Set(), antworten: [],
  };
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
    worker.bereit = true;
    worker.bereitSeit = Date.now();
    gesperrt.delete(id);
    log("ready", id, ms + " ms, belegt " + worker.used.toFixed(1) + " GiB");
    void frageHealth(worker);
    return worker;
  } catch (e) {
    // Was scheitert, hält weder Port noch Speicher — und steht mit Grund in der Tafel.
    sperren(id, grundVon(e?.text ?? e?.message), e?.text ?? e?.message);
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
async function retire(worker, ursache = () => lostTo(worker)) {
  worker.retiring = true;
  // PM131-3 (AC-P131-8): die Sperre steht vor dem Räumen — sonst zeigt die Seite unter dem Namen des
  // Modells die Werte der letzten Antwort weiter, als liefen sie noch. Den Satz sagt die Engine erst mit
  // ihrem Ende; er wird nach dem Stopp nachgetragen.
  const eintrag = gesperrt.get(worker.id) ?? { grund: "abgestuerzt", seit: iso(Date.now()), text: "" };
  gesperrt.set(worker.id, eintrag);
  if (worker.busy > 1)
    throw new Refusal(`${label(worker.id)} hat eine Antwort abgebrochen. Andere Antworten laufen weiter. Danach erneut senden.`);
  await stop(worker);
  eintrag.text = String((typeof ursache === "function" ? ursache() : ursache) || "").slice(0, 200);
}

async function relay(worker, j, res, gone, again) {
  const error = { reason: "" };
  // EPIC-P131 (ADR-0184 §6): t0 ist das Absenden an die Engine — nicht das Eintreffen ihrer Kopfzeilen,
  // die manche Engines erst mit dem ersten Stück senden und die sonst die Denkzeit verschwinden ließe.
  const zaehler = ohneZaehler ? null : stromzaehler();
  const usageEinspeisen = !!zaehler && worker.sonde?.usageStrom === "ja" && j.stream === true && j.stream_options == null;
  const upstream = await globalThis
    .fetch(worker.url + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // `shape` stellt das Modell auf die Kennung der Engine um: Die Wiederholung braucht den Körper unversehrt.
      // Meldet die Engine usage im Strom (prove() hat es belegt), bittet der Pool für den Klienten darum —
      // und behält den Schluss für den Zähler (EPIC-P131 §3.6). Der Klient bekommt denselben Strom wie vorher.
      body: JSON.stringify(
        shape(worker, {
          ...j,
          ...(usageEinspeisen ? { stream_options: { include_usage: true } } : {}),
        }),
      ),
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
      await retire(worker, failure(worker, cause));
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
  // Der Stromzähler sitzt auf den bereits zeilenweise zerlegten Stücken, die `names.push()` ohnehin
  // liefert — er puffert nicht und ändert den Strom nicht (AC-P131-7).
  if (zaehler) worker.aktiv.add(zaehler);
  const zählen = (text) => zaehler?.text(text);
  // Was an das Werkzeug geht: ohne den usage-Schluss, falls einer eingespeist wurde.
  const weiter = (text) => (usageEinspeisen ? ohneUsageSchluss(text, zählen) : (zählen(text), text));
  // Das Ende der Antwort: die Zeile kommt in die Tafel (letzte 12), der Zähler aus der laufenden Menge.
  const abschließen = (finish) => {
    if (!zaehler) return;
    worker.aktiv.delete(zaehler);
    zaehler.ende(finish);
    worker.letztesEnde = zaehler.z.tEnd;
    worker.antworten.push(antwortZeile(zaehler.z, `${zaehler.z.t0}-${worker.antworten.length}`));
    if (worker.antworten.length > 12) worker.antworten.shift();
  };
  let sent = false;
  let whole = false;
  // Was ohne Zeilenende blieb, kommt mit dem Ende der Antwort: Ein Körper ohne Strom endet so.
  const close = () => {
    const last = weiter(names.push(decoder.decode()) + names.end());
    whole ||= finished(last);
    if (names.names.size) log("rename", worker.id, [...names.names].join(", "));
    if (!last) return;
    if (!sent) res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") });
    sent = true;
    res.write(last);
  };
  try {
    for await (const part of upstream.body) {
      const text = weiter(names.push(decoder.decode(part, { stream: true })));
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
  if (gone.aborted) {
    abschließen("stopp");
    return true;
  }
  if (whole) {
    abschließen("stop");
    res.end();
    return true;
  }
  // Was scheitert, hält weder Port noch Speicher: Der nächste Prompt trifft sonst ein
  // Modell, das nur noch „unavailable“ sagt. Loom sagt seine Ursache mit ihrem Ende —
  // erst nach dem Stopp stehen die letzten Zeilen fest.
  abschließen("abgebrochen");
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

// EPIC-P131 (ADR-0184 §4/§6): die Rohform für die Sonde — Status und Form, nie der Inhalt.
function formVon(status, text) {
  if (status == null) return "fehlt";
  if (text.trim() === "") return "leer";
  try {
    JSON.parse(text);
    return "json";
  } catch {
    return "text";
  }
}
async function frageHealth(worker) {
  const r = await globalThis.fetch(worker.url + "/health", { signal: globalThis.AbortSignal.timeout(1500) }).catch(() => null);
  if (!r?.ok) {
    worker.sonde.health = { status: r?.status ?? null, form: r ? "leer" : "fehlt" };
    return;
  }
  worker.sonde.health = { status: r.status, form: formVon(r.status, await r.text().catch(() => "")) };
}
/** Stufe 1: Zähler, Live-Werte, Verteilungen und KV-Pool aus `/metrics`; die Echtzeit-Rate ist das Delta der Engine. */
async function liesMetrik(worker) {
  const r = await globalThis.fetch(worker.url + "/metrics", { signal: globalThis.AbortSignal.timeout(1500) }).catch(() => null);
  const text = r?.ok ? await r.text().catch(() => "") : "";
  // Eine fehlende Verbindung ist kein Befund der Engine (sie startet noch) — dann bleibt die Frage offen.
  if (!r) return;
  const m = liesMetriken(text);
  if (!worker.sonde.metrics) worker.sonde.metrics = { status: r.status, form: r.ok ? metrikForm(text) : "leer" };
  if (!m) return;
  const now = { at: Date.now(), zaehler: m.zaehler, live: m.live };
  worker.tempoTokS = tempoAus(worker.metrikPrev, now);
  worker.metrikPrev = now;
  worker.metrik = m;
}
// Jede Sekunde, solange irgendwo eine Antwort läuft, sonst alle zehn Sekunden — und einmal je Modell.
// Der Takt ist ein Schalter wie EVO_IDLE_MS: unter Last 1 s, im Leerlauf 10 s; Tests verkürzen beides.
const metrikMs = Number(process.env.EVO_METRIK_MS ?? 1000);
const leerlaufMs = Number(process.env.EVO_METRIK_LEERLAUF_MS ?? 10000);
const leerlaufTakte = Math.max(1, Math.round(leerlaufMs / metrikMs));
let metrikTick = 0;
setInterval(() => {
  metrikTick++;
  const last = [...pool.values()].some((w) => w.busy > 0 || w.aktiv.size > 0);
  for (const w of pool.values()) if (w.bereit && (last || !w.metrik || metrikTick % leerlaufTakte === 0)) void liesMetrik(w);
}, metrikMs).unref();

// Die Tafel (ADR-0184 §7): je Katalogmodell genau ein Zustand; was nicht gemeldet ist, bleibt null.
const KEIN_LIVE = { aktiv: null, phase: null, alterAktivS: null, wartende: null, tempoTokS: null, tempoStueckeS: null };
function zustandVon(id) {
  const w = pool.get(id);
  if (w) return [w.bereit ? "aktiv" : "lädt", w];
  if ((wartend.get(id) ?? 0) > 0) return ["wartet", null];
  if (gesperrt.has(id)) return ["gesperrt", null];
  return ["verfügbar", null];
}
function kurz(id) {
  const cfg = models.get(id);
  const [zustand, w] = zustandVon(id);
  const g = gesperrt.get(id);
  const now = Date.now();
  const zaehler = w ? [...w.aktiv] : [];
  const aelteste = zaehler.length ? Math.min(...zaehler.map((z) => z.z.t0)) : null;
  const erste = zaehler.map((z) => z.z.tFirst).filter((v) => v != null);
  const laufend = zaehler.length
    ? {
        seitS: runde((now - aelteste) / 1000, 1),
        erstesNachS: erste.length ? runde((Math.min(...erste) - aelteste) / 1000, 2) : null,
        stuecke: zaehler.reduce((n, z) => n + z.z.stuecke, 0),
      }
    : null;
  // Echtzeit aus dem Stromweg: Stücke der ältesten Antwort geteilt durch die Zeit seit ihrem ersten Stück.
  const aeltester = zaehler.find((z) => z.z.t0 === aelteste);
  const stueckeS = aeltester?.z.tFirst != null && now > aeltester.z.tFirst ? runde(aeltester.z.stuecke / ((now - aeltester.z.tFirst) / 1000), 1) : null;
  const live = w?.metrik ? { ...KEIN_LIVE, ...w.metrik.live, tempoTokS: w.tempoTokS, tempoStueckeS: stueckeS } : null;
  return {
    id,
    label: cfg.label,
    zustand,
    grund: zustand === "gesperrt" ? (g?.grund ?? "unbekannt") : null,
    seit: w ? iso(w.bereit ? w.bereitSeit : w.startSeit) : (g?.seit ?? null),
    letzt: w?.letztesEnde ? iso(w.letztesEnde) : null,
    // Der Planwert steht immer (P118 §3.1: „verfügbar — Planwert in GiB“); belegt erst, wenn geladen:
    // Bis dahin ist nichts gemessen, und 0 wäre eine Messung, die nicht stattfand (BUG-0521).
    giB: { belegt: w?.bereit ? runde(w.used) : null, plan: cfg.limit },
    kontext: cfg.context ?? null,
    live,
    laufend,
  };
}
function detail(id) {
  if (!models.has(id)) return null;
  const w = pool.get(id);
  const g = gesperrt.get(id);
  return {
    ...kurz(id),
    zaehler: w?.metrik?.zaehler ?? null,
    histogramm: w?.metrik?.histogramm ?? null,
    kv: w?.metrik?.kv ?? null,
    sonde: w?.sonde ?? { metrics: null, health: null, usageStrom: "nicht_gefragt" },
    wortlaut: g?.text ? g.text.slice(0, 200) : null,
    antworten: w?.antworten ?? [],
  };
}
// Eine Antwort fuer die Bruecke: Liste und je Modell das Detail — ein Vermittler-Aufruf genuegt (PM131-4).
const tafel = () => {
  const ids = [...models.keys()];
  return { erzeugt: iso(Date.now()), alterS: 0, modelle: ids.map(kurz), details: Object.fromEntries(ids.map((id) => [id, detail(id)])) };
};
const wartet = (id) => {
  wartend.set(id, (wartend.get(id) ?? 0) + 1);
  let fertig = false;
  return () => {
    if (fertig) return;
    fertig = true;
    wartend.set(id, Math.max(0, (wartend.get(id) ?? 1) - 1));
  };
};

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
    // EPIC-P131 (ADR-0184): die Tafel — Liste und Detail, nur lesen; die Brücke reicht beides weiter.
    if (req.url === "/status") return res.writeHead(200, jsonType).end(JSON.stringify(tafel()));
    if (req.url.startsWith("/status/")) {
      const id = decodeURIComponent(req.url.slice("/status/".length));
      const d = detail(id);
      return d
        ? res.writeHead(200, jsonType).end(JSON.stringify({ erzeugt: iso(Date.now()), alterS: 0, modell: d }))
        : res.writeHead(404, jsonType).end(JSON.stringify({ error: { message: `Unbekanntes Evo-Modell „${id.slice(0, 100)}“: der Katalog auf dem Evo führt es nicht.` } }));
    }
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
      // Wer auf den Exklusiv-Slot vor dem Start wartet, steht in der Tafel als „wartet“.
      const keinWarten = wartet(j.model);
      const mine = await exclusive(() => {
        keinWarten();
        if (res.destroyed) return null;
        if (warm) send({ line: "Prüfe Grafikspeicher und laufende Modelle" });
        return acquire(j.model, warm ? send : undefined, warm);
      }).finally(keinWarten);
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
