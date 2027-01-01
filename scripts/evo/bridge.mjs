import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { json } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { apiKey, entry, halogen, ids, laufend, ohneGeladenes } from "./catalog.mjs";

// Die Brücke ist der Schlichter um den Grafikspeicher des Evo (Beschluss
// 25.12.2026): Halogen und die Modelle des Pools laufen nie nebeneinander, denn
// Halogen braucht die Maschine allein — neben Muse kam es am 25.12.2026 150 s
// lang nicht zum ersten Textstück. Passt ein Modell des Pools nicht, weicht
// zuerst ein unbenutztes eigenes (das entscheidet der Pool), dann Halogen. Soll
// Halogen laufen, weichen die Modelle des Pools alle. Mitten in einer Antwort
// weicht nichts: Dann heißt der Grund, was noch läuft.

const zugang = process.env.AV_ZUGANG ?? "/usr/local/bin/av-zugang";
const port = Number(process.env.BRIDGE_PORT ?? 18340);
// „Expect:“ leer, sonst stünde bei großen Anfragen „100 Continue“ vor dem Status.
const curl = (seconds) => `curl -q -sSNi --max-time ${seconds} -H 'Expect:' --data-binary @-`;
const pool = (path) =>
  `${curl(1100)} --unix-socket $XDG_RUNTIME_DIR/ancientvoid-models/api.sock http://localhost/${path}`;
// Halogen nimmt am Anschluss des Evo selbst Anfragen ohne Schlüssel an. Derselbe SSH-Weg wie für
// den Pool: kein eigener Zugang, der für sich ausfallen kann (sim/P0071). Lange Frist, weil eine
// Antwort mit viel Nachdenken länger dauert und in Halogens Warteschlange stehen kann.
const halogenChat = `${curl(3600)} -H 'Content-Type: application/json' http://127.0.0.1:${halogen.port}/v1/chat/completions`;
const jsonType = { "Content-Type": "application/json" };
const event = (value) => JSON.stringify(value) + "\n";
// Was der Pool ablehnt, beginnt ebenfalls mit „Evo: “; im eigenen Satz steht es ohne.
const bare = (sentence) => sentence.replace(/^Evo: /, "");
/** Der Satz, wenn der Weg zum Evo steht: Sagt der Vermittler die Zeile (ssh, curl), steht sie dabei. */
const unreachable = (ursache) =>
  `Evo: über den Vermittler nicht erreichbar${ursache ? ` — ${ursache}` : ""} (Zugänge evo und evo-securesight sowie den Pool-Dienst auf dem Evo prüfen).`;

class Refusal extends Error {
  constructor(text) {
    super("Evo: " + text);
  }
}
class Busy extends Refusal {}
// systemd keeps stderr: a stop, a start and every refusal of the bridge become visible here.
const log = (what, text = "") =>
  process.stderr.write(
    `${new Date().toISOString()} evo-bridge ${what}${text ? " " + text : ""}\n`,
  );

// Führt einen Vermittler-Befehl aus und sammelt seine Ausgabe.
function broker(args) {
  return new Promise((resolve) => {
    const child = spawn(zugang, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (err += part));
    child.on("error", (e) => (err += e.message));
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

// Eine Anfrage an das Evo. curl -i schreibt zuerst die Kopfzeilen: `head()`
// liefert Status und Medientyp, `body()` danach den Strom. Endet die Antwort
// `res` vorzeitig, endet der Aufruf mit ihr.
function stream(command, body, res) {
  const child = spawn(zugang, ["ssh", "evo", command], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  // Scheitert schon der Start (Vermittler fehlt), sagt das Journal die Ursache.
  child.on("error", (e) => log("fehler", e.message));
  // Was der Vermittler (ssh, curl) auf die Fehlerausgabe sagt, geht weiter ins Journal. Die letzte
  // Zeile ist der Grund, wenn der Weg nicht trägt: Sie steht dann in der Zeile der Brücke und im Satz.
  let fehler = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (part) => {
    process.stderr.write(part);
    fehler = (fehler + part).slice(-2048);
  });
  const done = once(child, "close").catch(() => [1]);
  const chunks = child.stdout[Symbol.asyncIterator]();
  child.stdin.on("error", () => child.kill());
  child.stdin.end(JSON.stringify(body));
  // Endet die Antwort, endet der Aufruf — auch vorzeitig.
  res?.on("close", () => child.kill());
  let pending = Buffer.alloc(0);
  let rest;
  return {
    done,
    async head() {
      for (;;) {
        const at = pending.indexOf("\r\n\r\n");
        if (at >= 0) {
          const head = pending.subarray(0, at).toString();
          rest = pending.subarray(at + 4);
          return {
            status: Number(head.match(/^HTTP\/1\.1 (\d+)/)?.[1]),
            type: head.match(/^content-type: ([^\r\n]+)/im)?.[1] ?? "application/json",
          };
        }
        if (pending.length > 8192) throw Error();
        const { value, done: over } = await chunks.next();
        if (over) {
          // Das Ende der Fehlerausgabe kommt mit dem Ende des Kindes.
          await done;
          const grund = fehler.trimEnd().split("\n").at(-1).slice(0, 200);
          throw Object.assign(Error(grund), { ursache: grund });
        }
        pending = Buffer.concat([pending, value]);
      }
    },
    async *body() {
      if (rest.length) yield rest;
      yield* chunks;
    },
  };
}

// Eine kurze Anfrage an den Pool, deren Antwort vollständig gelesen wird.
async function ask(path, body) {
  const call = stream(pool(path), body);
  const { status } = await call.head();
  let text = "";
  for await (const chunk of call.body()) text += chunk;
  if ((await call.done)[0] !== 0) throw Error();
  return { status, text };
}

// Meldet das Ende der Antwort: Ein abgebrochener Strom wartet nicht auf eine Freigabe.
const lifeline = (res) => {
  const controller = new globalThis.AbortController();
  res.on("close", () => controller.abort());
  return controller.signal;
};

// Reicht eine Antwort an den Aufrufer weiter. Reißt der Weg mitten darin ab, endet die
// Verbindung sichtbar unvollständig statt wie eine fertige Antwort.
async function relay(res, { status, type }, call) {
  const signal = lifeline(res);
  res.writeHead(status, { "Content-Type": type });
  for await (const chunk of call.body())
    if (!res.write(chunk)) await once(res, "drain", { signal });
  if ((await call.done)[0] !== 0) return res.destroy();
  res.end();
}

// Leitet eine Chat-Antwort des Pools weiter. Eine Ablehnung (507) hält die Brücke
// zurück: Es kann an Halogen liegen, das dann weicht — der Satz kommt zurück.
async function forwardChat(res, call) {
  const head = await call.head();
  if (head.status !== 507) return relay(res, head, call);
  let text = "";
  for await (const chunk of call.body()) text += chunk;
  try {
    return JSON.parse(text).error.message;
  } catch {
    return "Der Pool auf dem Evo antwortet nicht.";
  }
}

// Leitet den Vorwärmstrom Zeile für Zeile weiter. Die Ablehnung steht immer
// allein am Ende: Sie wartet, bis feststeht, ob Halogen weicht und neu gestartet wird.
async function forwardWarm(res, call) {
  const { status, type } = await call.head();
  if (status !== 200) throw Error();
  // Nach einer Ablehnung läuft der wiederholte Start im selben Strom weiter.
  if (!res.headersSent) res.writeHead(200, { "Content-Type": type });
  const decoder = new globalThis.TextDecoder();
  let pending = "";
  let held;
  let ended = false;
  for await (const chunk of call.body()) {
    pending += decoder.decode(chunk, { stream: true });
    for (let at = pending.indexOf("\n"); at >= 0; at = pending.indexOf("\n")) {
      const line = pending.slice(0, at);
      pending = pending.slice(at + 1);
      const row = JSON.parse(line);
      if ("error" in row && row.busy === true) { res.write(event(row)); return; }
      if ("error" in row) held = row.error;
      else res.write(line + "\n");
      ended = true;
    }
  }
  // Ein Strom ohne Schlusszeile ist abgebrochen, nicht fertig.
  if (!ended) throw Error();
  return held;
}

async function servePool(res, body, warm) {
  // Ein Wechsel an Halogen (Start, Stopp) darf nicht neben dem Start eines Modells stehen.
  await exclusive(() => { state.poolRequests++; });
  tafelVerwerfen();
  try {
    await forwardPool(res, body, warm);
  } finally {
    state.poolRequests--;
  }
}

async function forwardPool(res, body, warm) {
  // Weiß die Brücke, dass Halogen läuft, weicht es vor dem ersten Versuch; sonst
  // sagt der Pool mit seiner Ablehnung, wer den Platz hält.
  if (state.up) await yieldHalogen(res, warm);
  for (let round = 0; ; round++) {
    const call = stream(pool(warm ? "warm" : ""), body, res);
    const held = warm ? await forwardWarm(res, call) : await forwardChat(res, call);
    if (held === undefined) return warm ? res.end() : undefined;
    const holders = round ? [] : JSON.parse((await ask("holders", {})).text).holders;
    if (!holders.includes(halogen.holder)) {
      if (warm) return res.end(event({ error: held }));
      return res.writeHead(507, jsonType).end(
        JSON.stringify({ error: { message: held } }),
      );
    }
    await yieldHalogen(res, warm);
  }
}

// Halogen weicht: Die Brücke hält es an, im Vorwärmstrom steht die Zeile davor.
async function yieldHalogen(res, warm) {
  await exclusive(() => stopHalogen(warm));
  if (!warm) return;
  // Die Zeile geht vor dem Kopf des Pools raus (BUG-0520): Ohne eigenen Kopf sendet Node ihn
  // ohne Medientyp, und die Hub-Route (/api/inference/evo) lehnt den Strom dann ab — das Modell
  // lädt trotzdem, die Oberfläche liest nur „nicht verfügbar“.
  if (!res.headersSent) res.writeHead(200, { "Content-Type": "application/x-ndjson" });
  res.write(event({ line: "Halogen wird angehalten" }));
}

// EPIC-P131 T131.6 (ADR-0184 §8): die Tafel lesen — GET /v1/status (Liste) und GET /v1/status/<id>
// (Detail), hinter denselben drei Bedingungen wie der Chat. Jeder Abruf am Pool ist ein Start von
// `av-zugang ssh`; die Brücke hält deshalb eine Tafel vor und holt nach, wenn ein Lesen älter ist als
// der Takt: eine Sekunde, solange ein Modell antwortet, sonst zehn (AC-P131-9). Gleichzeitige Leser
// teilen sich einen Lauf. Nur IDs, Labels und Zahlen gehen hinaus; Pfade im Satz der Engine werden
// gekürzt (PM131-6).
const tafelTaktMs = Number(process.env.BRIDGE_TAFEL_MS ?? 1000);
const tafelLeerlaufMs = Number(process.env.BRIDGE_TAFEL_LEERLAUF_MS ?? 10000);
const tafelMaxAltMs = Number(process.env.BRIDGE_TAFEL_MAX_ALT_MS ?? 30000);
const LISTE_BYTES = 6144;
const DETAIL_BYTES = 4096;
const tafel = { stand: null, von: 0, lauf: null };
const busy = (stand) =>
  stand.modelle.some((m) => m.laufend != null || (m.live?.aktiv ?? 0) >= 1 || m.zustand === "lädt" || m.zustand === "wartet");
/** Etwas geht gerade durch die Brücke (Vorwärmen oder Antwort): dann ist der Evo beschäftigt — auch wenn der
 *  zwischengespeicherte Stand das noch nicht weiß. Ein Kaltstart dauert 4–8 s; mit dem Leerlauf-Takt von 10 s
 *  am alten Stand wäre „lädt“ nie zu sehen (29.12.2026 live am Evo: 4,21 s Laden, Tafel zeigte „verfügbar“). */
const evoBeschaeftigt = () => state.poolRequests > 0;
/** Nach einem Auftrag durch die Brücke ist der Zwischenspeicher verdächtig: die nächste Lesung holt frisch. */
const tafelVerwerfen = () => {
  tafel.von = 0;
};
const pfadWeg = (text) => String(text ?? "").replace(/\/[^\s"',;|)]{2,}/g, "…").slice(0, 200);
function tafelHolen() {
  if (tafel.lauf) return tafel.lauf;
  tafel.lauf = (async () => {
    const { status, text } = await ask("status", {});
    if (status !== 200) throw Object.assign(Error("Pool antwortet mit HTTP " + status), { ursache: "der Pool auf dem Evo antwortet mit HTTP " + status });
    const stand = JSON.parse(text);
    if (typeof stand?.erzeugt !== "string" || !Array.isArray(stand.modelle)) throw Object.assign(Error("Tafel ohne Form"), { ursache: "der Pool auf dem Evo liefert die Tafel in unbekannter Form" });
    for (const d of Object.values(stand.details ?? {})) if (d?.wortlaut != null) d.wortlaut = pfadWeg(d.wortlaut);
    tafel.stand = stand;
    tafel.von = Date.now();
    return stand;
  })().finally(() => {
    tafel.lauf = null;
  });
  return tafel.lauf;
}
/** Die Tafel für einen Leser: frisch genug → Zwischenspeicher; sonst nachholen. Ein frischer Zwischenspeicher
 *  übersteht einen fehlenden Pool mit seinem Alter; ist er zu alt, kommt der Satz der Brücke (502). */
async function tafelLesen() {
  const alt = Date.now() - tafel.von;
  const takt = tafel.stand && (busy(tafel.stand) || evoBeschaeftigt()) ? tafelTaktMs : tafelLeerlaufMs;
  if (tafel.stand && alt < takt) return { stand: tafel.stand, veraltet: false };
  try {
    await tafelHolen();
    return { stand: tafel.stand, veraltet: false };
  } catch (e) {
    if (tafel.stand && Date.now() - tafel.von < tafelMaxAltMs) return { stand: tafel.stand, veraltet: true };
    throw e;
  }
}
const kappen = (wert, limit, schritt) => {
  let text = JSON.stringify(wert);
  if (text.length <= limit) return text;
  // Zu groß: erst Live-Werte der ungeladenen Modelle, dann Antworten im Detail, dann Live-Werte ganz.
  const kopie = JSON.parse(text);
  const liste = kopie.modelle ?? [kopie.modell];
  const ohne = (m, felder) => Object.fromEntries(Object.entries(m).filter(([name]) => !felder.includes(name)));
  for (const m of liste) if (m.zustand === "verfügbar") Object.assign(m, ohne(m, ["live", "laufend"]));
  schritt?.(kopie);
  text = JSON.stringify(kopie);
  if (text.length <= limit) return text;
  kopie.modelle = liste.map((m) => ohne(m, ["live", "laufend"]));
  return JSON.stringify({ ...kopie, gekuerzt: true });
};
async function tafelAntwort(req, res) {
  try {
    const { stand, veraltet } = await tafelLesen();
    const alterS = (Date.now() - Date.parse(stand.erzeugt)) / 1000;
    const kopf = { ...jsonType, "cache-control": "no-store", ...(veraltet ? { "x-ancientvoid-tafel": "veraltet" } : {}) };
    if (req.url === "/v1/status") {
      res.writeHead(200, kopf);
      return res.end(kappen({ erzeugt: stand.erzeugt, alterS: runde(alterS), modelle: stand.modelle }, LISTE_BYTES));
    }
    const id = decodeURIComponent(req.url.slice("/v1/status/".length));
    const modell = stand.details?.[id];
    if (!modell) {
      res.writeHead(404, jsonType);
      return res.end(JSON.stringify({ error: { message: "Unbekanntes Evo-Modell „" + id.slice(0, 100) + "“." } }));
    }
    res.writeHead(200, kopf);
    return res.end(kappen({ erzeugt: stand.erzeugt, alterS: runde(alterS), modell }, DETAIL_BYTES, (k) => {
      k.modell.antworten = k.modell.antworten.slice(-4);
    }));
  } catch (e) {
    log(e instanceof Refusal ? "refuse" : "fehler", e.message);
    if (res.headersSent) return res.destroy();
    res.writeHead(502, jsonType).end(JSON.stringify({ error: { message: e instanceof Refusal ? e.message : unreachable(e.ursache) } }));
  }
}
const runde = (v) => Math.round(v * 10) / 10;

// Halogen: Die Units gehören securesight. Die Brücke merkt sich, dass es läuft,
// und zählt die Antworten, die über sie laufen. Der Lebenszyklus und der Beginn
// einer Antwort laufen nacheinander: Was zwischen Prüfung und Stopp beginnt, weicht nicht.
const state = { up: false, active: 0, poolRequests: 0, used: 0 };
// Schonfrist (sim/P0071): So lange nach seiner letzten Antwort weicht Halogen keiner Chat-Anfrage an
// den Pool, sonst lädt die nächste Nachricht minutenlang neu. Eine Wahl in der Oberfläche
// (Vorwärmen) wechselt sofort.
const schonfristMs = Number(process.env.BRIDGE_HALOGEN_GRACE_MS ?? 15 * 60000);
let settled = Promise.resolve();
function exclusive(fn) {
  const result = settled.then(fn);
  settled = result.catch(() => {});
  return result;
}

// systemctl in der Sitzung von securesight, über den Vermittler.
async function unit(action, units = [halogen.unit]) {
  const { code, out, err } = await broker([
    "ssh",
    "evo-securesight",
    `systemctl --user ${action} ${units.join(" ")}`,
  ]);
  return { code, state: out.trim(), detail: (err || out).trim().slice(0, 300) };
}
const running = async () => (await unit("is-active")).state;

// Halogen gilt als bereit, wenn sein Dienst Anschluss nimmt: Ohne Schlüssel
// antwortet er mit 401. Der Weg führt am Live-Log-Proxy vorbei, der jede
// Anfrage protokolliert — so bleibt dort weder Zeile noch Abzug stehen.
async function answers() {
  const { out } = await broker([
    "ssh",
    "evo",
    `curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:${halogen.port}/v1/models`,
  ]);
  return /^[1-4]\d\d$/.test(out.trim());
}

const ready = () => {
  state.up = true;
  state.used = Date.now();
  log("halogen ready");
};

/** Halogen läuft und antwortet; vorher weichen die Modelle des Pools. */
async function ensureHalogen(report) {
  if (state.poolRequests)
    throw new Busy("Der Evo-Pool bearbeitet noch eine Anfrage. Halogen kann erst danach starten.");
  if (state.up) return;
  const up = (await running()) === "active";
  if (up && (await answers())) return ready();
  const room = await ask("evict", {});
  if (room.status !== 200) {
    const { error } = JSON.parse(room.text);
    const Failure = error.busy ? Busy : Refusal;
    throw new Failure(`${halogen.label} braucht den Grafikspeicher allein. ${bare(error.message)}`);
  }
  for (const id of JSON.parse(room.text).stopped) report({ line: "Stopp: " + entry(id).label });
  if (!up) {
    const started = await unit("start");
    if (started.code !== 0)
      throw new Refusal(`${halogen.label} startet nicht: ${started.detail}`);
    log("halogen start");
  }
  report({ line: up ? "Wartet auf Halogen" : "Startet Halogen" });
  report({ seconds: halogen.seconds });
  // Scheitert ein Versuch, wiederholt die Unit nach 30 s von selbst (Restart=on-failure):
  // Am 25.12.2026 brauchte es nach Qwen4 zwei Versuche, 237 s bis zur Antwort.
  const end = Date.now() + 300000;
  for (let i = 1; ; i++, await delay(2000)) {
    if (await answers()) return ready();
    if (i === 1 || i % 5 === 0) {
      const now = await running();
      if (now === "failed")
        throw new Refusal(
          `${halogen.label} startet nicht (Unit failed). Das Journal der Unit auf dem Evo nennt den Grund.`,
        );
    }
    if (Date.now() > end)
      throw new Refusal(`${halogen.label} antwortet nach fünf Minuten nicht.`);
  }
}

async function stopHalogen(gewaehlt) {
  if (state.active)
    throw new Busy(
      `${halogen.label} antwortet noch in einer anderen Session. Warten, bis es fertig ist, dann erneut senden.`,
    );
  const rest = state.used + schonfristMs - Date.now();
  if (!gewaehlt && rest > 0) {
    // Von außen gestoppt, gibt es nichts zu schonen.
    if ((await running()) !== "active") return void (state.up = false);
    throw new Busy(
      `${halogen.label} wurde gerade benutzt und bleibt noch ${Math.ceil(rest / 60000)} min geladen. Ein Modell in der Oberfläche zu wählen, wechselt sofort.`,
    );
  }
  const stopped = await unit("stop", halogen.units);
  if (stopped.code !== 0)
    throw new Refusal(`${halogen.label} lässt sich nicht anhalten: ${stopped.detail}`);
  state.up = false;
  log("halogen stop");
}

async function serveHalogen(res, body, warm) {
  if (warm) {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.write(event({ line: "Warte auf die Speicherprüfung" }));
    try {
      await exclusive(() => ensureHalogen((row) => res.write(event(row))));
      res.write(event({ ready: true }));
    } catch (e) {
      // Was die Brücke ablehnt, ist ein Satz; alles andere heißt: Der Weg zum Evo steht nicht.
      log(e instanceof Refusal ? "refuse" : "fehler", e.message);
      res.write(event({ ...(e instanceof Busy && { busy: true }), error: e instanceof Refusal ? e.message : unreachable(e.ursache) }));
    }
    return res.end();
  }
  for (let round = 0; ; round++) {
    await exclusive(async () => {
      if (res.destroyed) throw Error("Abgebrochen");
      await ensureHalogen(() => {});
      state.active++;
    });
    try {
      if (res.destroyed) return;
      const call = stream(halogenChat, body, res);
      let ursache;
      const head = await call.head().catch((e) => void (ursache = e.ursache));
      if (head && head.status < 502) return await relay(res, head, call);
      // Antwortet Halogen nicht, stimmt der gemerkte Stand nicht mehr (Unit von außen
      // gestoppt, Absturz): Die nächste Prüfung zählt; einmal neu.
      state.up = false;
      if (round || res.destroyed) throw Object.assign(Error(ursache), { ursache });
    } finally {
      state.active--;
      state.used = Date.now();
    }
  }
}

// Wer gerade geladen ist, antwortet: erst Halogen, dann das zuletzt benutzte Modell des Pools. Läuft
// die Prüfung in der Reihe hinter einem Halogen-Start, gilt schon dessen Ergebnis.
function geladen() {
  return exclusive(async () => {
    if ((await running()) === "active") return halogen.id;
    state.up = false;
    const { status, text } = await ask("status", {});
    const da = status === 200 ? JSON.parse(text).modelle.filter((m) => m.zustand === "aktiv" || m.zustand === "lädt") : [];
    da.sort((a, b) => String(b.letzt).localeCompare(String(a.letzt)));
    return da[0]?.id ?? ohneGeladenes;
  });
}

createServer(async (req, res) => {
  if (
    req.headers.origin ||
    req.headers.host !== "127.0.0.1:" + port ||
    req.headers.authorization !== "Bearer " + apiKey
  )
    return res.writeHead(403).end();
  if (req.url === "/v1/models")
    return res.writeHead(200, jsonType).end(
      JSON.stringify({
        object: "list",
        data: [...ids, laufend].map((id) => ({ id, object: "model" })),
      }),
    );
  if (req.method === "GET" && (req.url === "/v1/status" || req.url.startsWith("/v1/status/")))
    return void tafelAntwort(req, res);
  const warm = req.url === "/v1/warm";
  if (req.method !== "POST" || (!warm && req.url !== "/v1/chat/completions"))
    return res.writeHead(404).end();
  try {
    const body = await json(req);
    if (body.model === laufend && !warm) {
      body.model = await geladen();
      log("laufend", body.model);
    }
    if (!ids.includes(body.model)) return res.writeHead(400).end();
    if (body.model === halogen.id)
      return await serveHalogen(res, body, warm);
    await servePool(res, body, warm);
  } catch (e) {
    log(e instanceof Refusal ? "refuse" : "fehler", e.message);
    if (warm && e instanceof Busy) {
      if (!res.headersSent) res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      return res.end(event({ error: e.message, busy: true }));
    }
    if (res.headersSent) return res.destroy();
    res.writeHead(e instanceof Refusal ? 507 : 502, jsonType).end(
      JSON.stringify({ error: { message: e instanceof Refusal ? e.message : unreachable(e.ursache) } }),
    );
  }
}).listen(port, "127.0.0.1");
