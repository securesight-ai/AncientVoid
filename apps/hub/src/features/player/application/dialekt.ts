import type { CliampTransport } from "./ports.ts";

type Json = Record<string, unknown>;

/**
 * BUG-0437 (Issue #1594): cliamp 3.1.0 spricht das IPC-Protokoll 3 — andere Methoden- und
 * Themennamen, der Zustand in Gruppen, `call` wartet auf das Ergebnis. Die Brücke und der
 * Contract (PLAYER_CONTROL_OPS) bleiben bei den Namen von 2.4.1; dieser Transport übersetzt
 * in beide Richtungen. Die Karten sind die von cliamp selbst (docs/upgrading-ipc-v3.md in
 * bjarneo/cliamp, Tag v3.1.0: Method Map, State Map, Topic Map).
 *
 * Welche Version der Daemon spricht, steht in der Gestalt jeder Antwort (`snapshot` = 2,
 * `player`/`queue` = 3) — ohne zusätzlichen Aufruf, und nach einem Update des Daemons gleich
 * in der nächsten Antwort. Was der Transport nicht kennt, reicht er unverändert durch: dann
 * scheitert der Aufruf wie ohne ihn, am gleichen Grund.
 */

/** Vertragsname → Methode von Protokoll 3; `params` benennt die Parameter um. */
interface Ruf {
  methode: string;
  params?: (p: Json) => Json;
}

/** 2.4.1: „on“, „off“ oder „toggle“ — 3 nimmt `enabled`, und ohne Vorgabe schaltet es selbst um. */
function schalter(p: Json): Json {
  if (p.name === "on" || p.name === "off") return { enabled: p.name === "on" };
  if (p.name === "toggle") return {};
  return p;
}

const RUF_3: Readonly<Record<string, Ruf>> = {
  play: { methode: "player.play" },
  pause: { methode: "player.pause" },
  stop: { methode: "player.stop" },
  toggle: { methode: "player.toggle" },
  next: { methode: "player.next" },
  prev: { methode: "player.prev" },
  "runtime.toggle": { methode: "player.toggle" },
  "runtime.next": { methode: "player.next" },
  "runtime.prev": { methode: "player.prev" },
  seek: { methode: "player.seek", params: ({ value }) => ({ delta: value }) },
  "seek.absolute": { methode: "player.seek", params: ({ value }) => ({ position: value }) },
  speed: { methode: "player.speed", params: ({ value }) => ({ ratio: value }) },
  volume: { methode: "player.volume", params: ({ value }) => ({ db: value }) },
  "volume.adjust": { methode: "player.volume", params: ({ value }) => ({ delta: value }) },
  mono: { methode: "player.mono", params: schalter },
  shuffle: { methode: "queue.shuffle", params: schalter },
  repeat: { methode: "queue.repeat", params: ({ name }) => (typeof name === "string" && name !== "cycle" ? { mode: name } : {}) },
  history: { methode: "history.list" },
  "history.clear": { methode: "history.clear" },
  "playnext.list": { methode: "playnext.list" },
  "queue.list": { methode: "queue.list" },
  "runtime.queue.list": { methode: "queue.list" },
  "runtime.status": { methode: "state.get" },
};

/** Methode von Protokoll 3 → die Vertragsnamen, die sie erfüllt (zwei bei volume, seek, toggle, next …). */
const NAMEN_2: Readonly<Record<string, readonly string[]>> = (() => {
  const namen: Record<string, string[]> = { "device.list": ["device"], "device.set": ["device"] };
  for (const [op, { methode }] of Object.entries(RUF_3)) (namen[methode] ??= []).push(op);
  return namen;
})();

/** `device` war in 2.4.1 Liste und Setter in einem Aufruf; 3 trennt beides. */
function ruf3(op: string, params: Json): { methode: string; params: Json } | null {
  if (op === "device") return params.name === "list" ? { methode: "device.list", params: {} } : { methode: "device.set", params };
  const ruf = RUF_3[op];
  return ruf ? { methode: ruf.methode, params: ruf.params ? ruf.params(params) : params } : null;
}

const THEMA_3: Readonly<Record<string, string>> = {
  "runtime.state": "state",
  "runtime.playback": "player",
  "runtime.playlist": "queue",
  "runtime.settings": "settings",
  "runtime.job": "job",
};
const THEMA_2: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(THEMA_3).map(([alt, neu]) => [neu, alt]));

/**
 * `open` spielt in Protokoll 3 selbst und wartet auf das Laden — ein YouTube-Link dauert
 * mit yt-dlp seine Sekunden; cliamp selbst wartet bis zu 5 Minuten. Unter der Frist, nach
 * der ein Vermittler die Anfrage beendet.
 */
const OPEN_FRIST_MS = 60_000;

/** Die größte Seite, die `queue.list` ausgibt — ohne Vorgabe wären es 100 von 500. */
const GROESSE_SEITE = 500;

function istObj(wert: unknown): wert is Json {
  return wert !== null && typeof wert === "object" && !Array.isArray(wert);
}

/** `["remote","call",op,(--wait)?,(--params,json)?]` → Methodenaufruf von Protokoll 3. */
function rufArgumente(args: readonly string[]): string[] {
  const op = args[2] ?? "";
  const params = args.includes("--params") ? (safeParse(args[args.indexOf("--params") + 1] ?? "")) : {};
  const ruf = istObj(params) ? ruf3(op, params) : null;
  if (!ruf) return [...args];
  const leer = Object.keys(ruf.params).length === 0;
  const mitSeite = leer && (op === "queue.list" || op === "runtime.queue.list") ? { limit: GROESSE_SEITE } : ruf.params;
  return ["remote", "call", ruf.methode, ...(Object.keys(mitSeite).length ? ["--params", JSON.stringify(mitSeite)] : [])];
}

function faehigkeiten2(caps: Json): Json {
  const methods = Array.isArray(caps.methods) ? caps.methods : [];
  return { result: methods.flatMap((m: Json) => (NAMEN_2[String(m.name)] ?? []).map((name) => ({ ...m, name }))) };
}

/** Ein Titel: `duration`, `favorite` und `play_next` heißen in 2 `duration_secs`, `bookmark`, `queue_position`. */
function titel(wert: unknown): Json | null {
  if (!istObj(wert)) return null;
  const { duration, favorite, play_next, ...rest } = wert;
  return {
    ...rest,
    ...(duration !== undefined ? { duration_secs: duration } : {}),
    ...(favorite !== undefined ? { bookmark: favorite } : {}),
    ...(play_next !== undefined ? { queue_position: play_next } : {}),
  };
}

/** Die Zustandskarte umgekehrt: die Gruppen player/track/queue/settings zurück in den Snapshot von 2. */
function snapshot2(state: Json): Json {
  const player = istObj(state.player) ? state.player : {};
  const queue = istObj(state.queue) ? state.queue : {};
  const settings = istObj(state.settings) ? state.settings : {};
  const eq = istObj(settings.eq) ? settings.eq : {};
  const track = titel(state.track);
  return {
    revision: state.revision,
    state: player.state,
    position: player.position,
    duration: player.duration,
    seekable: player.seekable,
    ...(player.stream_error !== undefined ? { stream_error: player.stream_error } : {}),
    track,
    logical_track: player.detached ? titel(queue.current) : track,
    playlist_revision: queue.revision,
    index: queue.index,
    total: queue.length,
    play_next_total: queue.play_next,
    shuffle: queue.shuffle,
    repeat: queue.repeat,
    ...(queue.source !== undefined ? { playlist: queue.source } : {}),
    volume: settings.volume,
    speed: settings.speed,
    mono: settings.mono,
    eq_preset: eq.preset,
    eq_bands: eq.bands,
    visualizer: settings.visualizer,
    theme: settings.theme,
    device: settings.device,
  };
}

/** Eine Ereigniszeile: der Themenname zurück in 2, alles andere bleibt, wie es kam. */
function ereignis2(line: string): string {
  const ereignis = safeParse(line);
  if (!istObj(ereignis) || typeof ereignis.event !== "string" || !THEMA_2[ereignis.event]) return line;
  return JSON.stringify({ ...ereignis, event: THEMA_2[ereignis.event] });
}

/** cliamp 3 meldet einen Fehler als `{code, message}` auf stderr — daraus der Grund im Satz. */
function fehlgeschlagen(err: unknown): Json | null {
  const fehler = safeParse(err instanceof Error ? err.message : String(err));
  if (!istObj(fehler) || typeof fehler.code !== "string" || typeof fehler.message !== "string") return null;
  return { job: { state: "failed", error: `${fehler.code}: ${fehler.message}` } };
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Der Transport für die Brücke: ruft `inner` so, wie der Daemon spricht, und antwortet in der Gestalt von 2. */
export function mitCliampDialekt(inner: CliampTransport): CliampTransport {
  let version: 2 | 3 | null = null;
  return {
    async json(args, opts) {
      if (args[0] !== "remote") return inner.json(args, opts);
      if (args[1] === "capabilities") {
        const caps = await inner.json(args, opts);
        if (istObj(caps)) version = Array.isArray(caps.result) ? 2 : caps.protocol === 3 ? 3 : version;
        return version === 3 && istObj(caps) ? faehigkeiten2(caps) : caps;
      }
      if (args[1] === "state") {
        const state = await inner.json(args, opts);
        if (istObj(state)) version = "snapshot" in state ? 2 : "player" in state && "queue" in state ? 3 : version;
        return version === 3 && istObj(state) ? { snapshot: snapshot2(state) } : state;
      }
      if (args[1] === "call" && version === 3) {
        try {
          return { job: { state: "succeeded", result: await inner.json(rufArgumente(args), opts) } };
        } catch (err) {
          const fails = fehlgeschlagen(err);
          if (fails) return fails;
          throw err;
        }
      }
      return inner.json(args, opts);
    },
    async ok(args, opts) {
      const frist = args[0] === "open" && version === 3 ? Math.max(OPEN_FRIST_MS, opts?.timeoutMs ?? 0) : undefined;
      return inner.ok(args, frist === undefined ? opts : { timeoutMs: frist });
    },
    text: (args, opts) => inner.text(args, opts),
    stream(args, onLine, signal) {
      if (version !== 3 || args[0] !== "remote" || args[1] !== "events") return inner.stream(args, onLine, signal);
      return inner.stream([...args.slice(0, 2), ...args.slice(2).map((thema) => THEMA_3[thema] ?? thema)], (line) => onLine(ereignis2(line)), signal);
    },
    startDaemon: (onExit) => inner.startDaemon(onExit),
  };
}
