/**
 * EPIC-P109 T109.2: setzt vor dem App-Start den Demo-Hub im Browser ein.
 * Die HTTP-Clients (app/api.ts, features/<f>/infrastructure/api.ts) bleiben unverändert; abgefangen
 * wird an den Browser-Schnittstellen:
 * fetch, WebSocket, EventSource, sendBeacon, Service Worker und der Token-Speicher.
 */
import { createDemoRouter, type DemoAnswer, type DemoRouter } from "../domain/router.ts";
import type { Recording } from "../domain/recording.ts";
import { createDemoState, readDemoScenario } from "../domain/state.ts";
import type { DemoEvent } from "../domain/tour.ts";
import { demoMockup } from "./mockup.ts";
import recording from "./recording.json";

const TOKEN_KEY = "ancientvoid.token";
const DEMO_TOKEN = "demo";

const warn = (msg: string) => console.warn(`[demo] ${msg}`);

function toBytes(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toResponse(a: DemoAnswer): Response {
  if (a.warn) warn(a.warn);
  const noBody = a.status === 204 || a.status === 304;
  return new Response(noBody ? null : a.base64 ? toBytes(a.body) : a.body, { status: a.status, headers: { "content-type": a.type || "application/json" } });
}

/** Spielt aufgezeichnete Frames ab; Pfade ohne Aufnahme (Terminal, STT) schließen sofort. */
class DemoSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;
  readyState = 0;
  binaryType: BinaryType = "blob";
  bufferedAmount = 0;
  extensions = "";
  protocol = "";
  readonly url: string;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  private frames: string[] | undefined;
  private replayed = false;

  constructor(url: string | URL, router: DemoRouter) {
    super();
    this.url = String(url);
    this.frames = router.socketFrames(this.url);
    setTimeout(() => {
      if (!this.frames) {
        warn(`Socket in der Demo nicht verfügbar: ${new URL(this.url).pathname}`);
        this.emit("error", new Event("error"));
        this.finish(4501, "demo_unavailable");
        return;
      }
      this.readyState = 1;
      this.emit("open", new Event("open"));
    }, 0);
  }

  private emit(type: "open" | "message" | "close" | "error", e: Event) {
    const handler = this[`on${type}`] as ((e: Event) => void) | null;
    handler?.call(this, e);
    this.dispatchEvent(e);
  }

  private finish(code: number, reason: string) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close", new CloseEvent("close", { code, reason, wasClean: true }));
  }

  send(data: string) {
    if (this.readyState !== 1) return;
    let type = "";
    try {
      type = (JSON.parse(String(data)) as { type?: string }).type ?? "";
    } catch {
      return;
    }
    if (type === "ping") {
      setTimeout(() => this.emit("message", new MessageEvent("message", { data: JSON.stringify({ type: "pong" }) })), 0);
      return;
    }
    // Erstes „hello“ bekommt den aufgezeichneten Stand; spätere resyncs sind in der Demo still.
    if (type === "hello" && !this.replayed) {
      this.replayed = true;
      const frames = this.frames ?? [];
      frames.forEach((f, i) => setTimeout(() => this.readyState === 1 && this.emit("message", new MessageEvent("message", { data: f })), 10 * (i + 1)));
    }
  }

  close(code = 1000, reason = "") {
    this.finish(code, reason);
  }
}

/** Medien-Ströme gibt es in der Demo nicht: sofort geschlossen, mit Fehlerereignis. */
class DemoEventSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSED = 2;
  readyState = 2;
  readonly url: string;
  readonly withCredentials = false;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  constructor(url: string | URL) {
    super();
    this.url = String(url);
    warn(`EventSource in der Demo nicht verfügbar: ${this.url}`);
    setTimeout(() => {
      const e = new Event("error");
      this.onerror?.call(this, e);
      this.dispatchEvent(e);
    }, 0);
  }
  close() {
    this.readyState = 2;
  }
}

function installTokenInMemory() {
  // AC-P109-5: der Demo-Token liegt nie in localStorage, nur in diesem Speicher.
  const proto = Storage.prototype;
  const get = proto.getItem;
  const set = proto.setItem;
  const remove = proto.removeItem;
  proto.getItem = function (this: Storage, key: string) {
    return this === localStorage && key === TOKEN_KEY ? DEMO_TOKEN : get.call(this, key);
  };
  proto.setItem = function (this: Storage, key: string, value: string) {
    if (this === localStorage && key === TOKEN_KEY) return;
    set.call(this, key, value);
  };
  proto.removeItem = function (this: Storage, key: string) {
    if (this === localStorage && key === TOKEN_KEY) return;
    remove.call(this, key);
  };
  remove.call(localStorage, TOKEN_KEY);
}

/** Muss vor dem Import von `app/main.tsx` laufen. `onEvent` erhält Ereignisse des Demo-Zustands. */
export function installDemoHub(onEvent?: (e: DemoEvent) => void): void {
  const rec = recording as Recording;
  const clock = () => Date.now();
  const scenario = readDemoScenario(location.search);
  const router = createDemoRouter(rec, location.origin, clock, createDemoState(rec, clock, onEvent, scenario));
  const realFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : undefined;
    const url = req ? req.url : String(input);
    const method = init?.method ?? req?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : req && method !== "GET" ? await req.clone().text() : undefined;
    if (method === "GET" && url.includes("/api/mockups")) {
      const preview = demoMockup(new URL(url, location.origin));
      if (preview) return preview;
    }
    const decision = router.route(method, url, body);
    if (decision.kind === "static") return realFetch(input, init);
    return toResponse(decision.answer);
  };

  const Socket = function (url: string | URL) {
    return new DemoSocket(url, router);
  } as unknown as typeof WebSocket;
  Object.assign(Socket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  globalThis.WebSocket = Socket;
  globalThis.EventSource = DemoEventSource as unknown as typeof EventSource;

  if ("sendBeacon" in navigator) {
    navigator.sendBeacon = (url: string | URL) => {
      warn(`sendBeacon verworfen: ${String(url)}`);
      return true;
    };
  }
  // Kein Service Worker im Demo-Bündel (AC-P109-5); main.tsx ruft register() trotzdem.
  if ("serviceWorker" in navigator) {
    Object.defineProperty(navigator.serviceWorker, "register", {
      value: () => new Promise<ServiceWorkerRegistration>(() => undefined),
      configurable: true,
    });
  }
  installTokenInMemory();
}
