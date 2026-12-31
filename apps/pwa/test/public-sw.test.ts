import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Der Service Worker liegt als fertige Datei in `public/` und läuft ohne Build — deshalb
 * prüft diese Datei die zwei Zusagen, die BUG-0186 dauerhaft zubinden sind.
 */
const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

describe("Service Worker: Manifest bleibt draußen (BUG-0186)", () => {
  it("das Vorlade-Set enthält kein Manifest", () => {
    const shell = sw.match(/const SHELL = \[([^\]]*)\]/);
    expect(shell, "SHELL-Eintrag in sw.js gefunden").not.toBeNull();
    expect(shell![1]).not.toContain("manifest.webmanifest");
  });

  it("beim Aktivieren wird jedes Manifest-Exemplar aus jedem Cache geworfen", () => {
    expect(sw).toMatch(/async function dropCachedManifest/);
    expect(sw).toMatch(/\.then\(dropCachedManifest\)/);
  });

  it("die Cache-Version folgt dem Schema und ist mindestens auf der jetzigen Stufe", () => {
    // v6 ist der Schnitt: alle früheren Stufen hatten das Manifest vorgeladen und
    // installierten ohne Byte-Änderung nie einen neuen Worker.
    const version = sw.match(/const CACHE_VERSION = "ancientvoid-v(\d+)"/);
    expect(version, "CACHE_VERSION in sw.js").not.toBeNull();
    expect(Number(version![1])).toBeGreaterThanOrEqual(6);
  });

  it("der Worker beantwortet die Stand-Anfrage der Oberfläche", () => {
    expect(sw).toMatch(/addEventListener\("message"/);
    expect(sw).toMatch(/"ancientvoid:sw-info"/);
  });

  it("der Fetch-Handler lagert das Manifest nie ein (live auf dem Gerät gemessen)", () => {
    // Ohne diese Sonderbehandlung schreibt networkFirstShell jede Antwort in den Cache —
    // und das Manifest wäre nach dem ersten Laden wieder eingebaut, trotzactivate-Raeumung.
    expect(sw).toMatch(/endsWith\("\/manifest\.webmanifest"\)/);
    expect(sw).toMatch(/event\.respondWith\(fetch\(req\)\)/);
  });
});

describe("Service Worker: Entwürfe offline (EPIC-P99 T99.9, K10)", () => {
  const body = sw.match(/const CACHEABLE_API_PATTERNS = \[([\s\S]*?)\n\];/)![1]!;

  it("Liste, Plan und Ansicht eines Entwurfs sind cachebar — die Entscheidung (POST) nicht", () => {
    expect(body).toContain("\\/api\\/mockups$/");
    expect(body).toContain("\\/api\\/mockups\\/[^/]+$/");
    expect(body).toContain("\\/api\\/mockups\\/[^/]+\\/render$/");
    expect(body).not.toContain("decision");
  });
});

describe("Service Worker: Stand der Zweitmeinung ohne Verbindung (BUG-0446, K10)", () => {
  /**
   * Lädt den echten Worker mit einem Cache, der nur zurückgibt, was der Worker vorher selbst eingelagert hat —
   * so entscheidet allein die Liste `CACHEABLE_API_PATTERNS` darüber, was ein Kaltstart ohne Verbindung findet.
   */
  function worker() {
    const handlers = new Map<string, (event: unknown) => void>();
    const stored = new Map<string, Response>();
    const caches = {
      open: async () => ({
        put: async (req: { url: string }, res: Response) => void stored.set(new URL(req.url).pathname, res),
        match: async (req: { url: string }) => stored.get(new URL(req.url).pathname),
      }),
    };
    let network: () => Promise<Response> = () => Promise.resolve(new Response("{}", { status: 200 }));
    new Function("self", "caches", "fetch", sw)(
      { addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn), location: { origin: "http://hub" } },
      caches,
      () => network(),
    );
    return {
      ask(path: string, net: () => Promise<Response>): Promise<Response> {
        network = net;
        let answer!: Promise<Response>;
        handlers.get("fetch")!({ request: { method: "GET", url: `http://hub${path}`, signal: new AbortController().signal }, respondWith: (r: Promise<Response>) => (answer = r) });
        return answer;
      },
    };
  }

  it("ein unter dem Worker gelesener Stand kommt ohne Verbindung zurück — mit der Zeit seiner Speicherung, nicht als 503", async () => {
    const w = worker();
    const weg = "/api/sessions/quelle-1/second-opinion";
    const gescannt = JSON.stringify({ requests: [], unknown: 0, unreadable: 0 });
    expect((await w.ask(weg, async () => new Response(gescannt, { status: 200 }))).status).toBe(200);
    const offline = await w.ask(weg, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(offline.status).toBe(200);
    expect(offline.headers.get("X-AncientVoid-Cached-At")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(await offline.json()).toEqual(JSON.parse(gescannt));
  });
});

describe("Service Worker: Push zur offenen App (BUG-0223, ADR-0026 Nachträge)", () => {
  const FCM = "https://fcm.googleapis.com/fcm/send/a";
  const APPLE = "https://web.push.apple.com/a";
  /** Was ein Fenster auf die Frage „gesehen?“ tut: antworten, schweigen (eingefroren, alter Stand) oder scheitern. */
  type Window = { visible?: boolean; says: boolean | "nothing" | "throws" };

  /** Schickt dem echten Worker eine Push-Nachricht und liefert die gezeigten Betriebssystem-Meldungen. */
  async function push(o: { windows: Window[]; /** Vorgeladene Dateien; `null` = der Speicher lässt sich nicht lesen. */ cached?: Record<string, Uint8Array> | null; endpoint?: string | null; data?: object; windowsFail?: boolean; subscriptionFails?: boolean }) {
    const handlers = new Map<string, (event: unknown) => void>();
    const shown: { title: string; url: string; icon: string | undefined; badge: string | undefined }[] = [];
    const asked: unknown[] = [];
    const self = {
      addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn),
      location: { origin: "http://hub" },
      clients: {
        matchAll: async () => {
          if (o.windowsFail) throw new Error("clients");
          return o.windows.map((w) => ({
            visibilityState: w.visible === false ? "hidden" : "visible",
            postMessage: (message: unknown, [port]: [MessagePort]) => {
              if (w.says === "throws") throw new Error("weg");
              asked.push(message);
              if (w.says !== "nothing") port.postMessage({ seen: w.says });
            },
          }));
        },
      },
      registration: {
        showNotification: async (title: string, options: { data: { url: string }; icon?: string; badge?: string }) => void shown.push({ title, url: options.data.url, icon: options.icon, badge: options.badge }),
        pushManager: {
          getSubscription: async () => {
            if (o.subscriptionFails) throw new Error("push");
            return o.endpoint === null ? null : { endpoint: o.endpoint ?? FCM };
          },
        },
      },
    };
    const caches = {
      match: async (path: string) => {
        if (o.cached === null) throw new Error("caches");
        const file = o.cached?.[path];
        return file && new Response(new Uint8Array(file));
      },
    };
    const network = () => { throw new Error("Eine Meldung wartet nie auf das Netz"); };
    new Function("self", "caches", "fetch", sw)(self, caches, network);
    let done!: Promise<unknown>;
    handlers.get("push")!({ data: { json: () => o.data ?? { id: 1, category: "done", title: "Antwort ist da", sessionId: "s1", view: "chat" } }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    return { titles: shown.map((n) => n.title), url: shown[0]?.url, icon: shown[0]?.icon, badge: shown[0]?.badge, asked };
  }

  it("still nur, wenn ein Fenster bestätigt, dass der Mensch die Nachricht dort sieht", async () => {
    const seen = await push({ windows: [{ says: true }] });
    expect(seen.titles).toEqual([]);
    expect(seen.asked).toEqual([{ type: "ancientvoid:push-seen", sessionId: "s1" }]);
    expect((await push({ windows: [{ says: false }] })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: false }, { says: true }] })).titles).toEqual([]);
  });

  it("ein sichtbar gemeldetes, aber eingefrorenes Fenster antwortet nicht: die Meldung kommt (sim/P0083)", async () => {
    const began = Date.now();
    expect((await push({ windows: [{ says: "nothing" }] })).titles).toEqual(["Antwort ist da"]);
    expect(Date.now() - began).toBeLessThan(3000);
  });

  it("verdeckte oder geschlossene App: die Meldung kommt ohne Rückfrage, auf jedem Push-Dienst", async () => {
    for (const endpoint of [FCM, APPLE]) {
      const hidden = await push({ windows: [{ visible: false, says: true }], endpoint });
      expect(hidden.titles).toEqual(["Antwort ist da"]);
      expect(hidden.asked).toEqual([]);
      expect((await push({ windows: [], endpoint })).titles).toEqual(["Antwort ist da"]);
    }
  });

  it("Apple: auch bei gesehener Nachricht — nach drei stillen Nachrichten löscht WebKit das Abo", async () => {
    expect((await push({ windows: [{ says: true }], endpoint: APPLE })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: true }], endpoint: "https://api.push.apple.com/a" })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: true }], endpoint: "https://push.apple.com.evil.example/a" })).titles).toEqual([]);
  });

  it("lässt sich die Lage nicht feststellen, wird gezeigt: lieber doppelt als verloren", async () => {
    expect((await push({ windows: [{ says: true }], windowsFail: true })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: true }], subscriptionFails: true })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: true }], endpoint: null })).titles).toEqual(["Antwort ist da"]);
    expect((await push({ windows: [{ says: "throws" }] })).titles).toEqual(["Antwort ist da"]);
  });

  it("der Testknopf zeigt die Zustellung gerade bei offener App", async () => {
    expect((await push({ windows: [{ says: true }], data: { test: true } })).titles).toEqual(["AncientVoid — Test"]);
  });

  it("die Symbole stecken in der Meldung: Chrome zeigt sie erst, wenn jedes Symbol geladen ist, und der Hub ist vom schlafenden Handy aus nicht erreichbar (sim/P0083 V3)", async () => {
    const cached = { "/icons/icon-192.png": new Uint8Array([137, 80, 78, 71, 0, 255]), "/icons/favicon-32.png": new Uint8Array([1, 2, 3]) };
    const with_ = await push({ windows: [], cached });
    expect(with_.icon).toBe("data:image/png;base64,iVBORwD/");
    expect(with_.badge).toBe("data:image/png;base64,AQID");
    // Vorgeladen wird beides, sonst stünde beim ersten Mal keines bereit.
    const shell = sw.match(/const SHELL = \[([^\]]*)\]/)![1]!;
    expect(shell).toContain("ICON, BADGE");
  });

  it("fehlt ein Symbol oder ist der Speicher nicht lesbar, kommt die Meldung ohne Symbol statt gar nicht", async () => {
    for (const cached of [{}, null]) {
      const without = await push({ windows: [], cached });
      expect(without.titles).toEqual(["Antwort ist da"]);
      expect(without.icon).toBeUndefined();
      expect(without.badge).toBeUndefined();
    }
  });

  it("Tippen führt dorthin, wo das Gespräch steht: Chat in den Chat, alles andere in die Session", async () => {
    expect((await push({ windows: [] })).url).toBe("/#/chat/s1");
    expect((await push({ windows: [], data: { id: 2, category: "done", title: "t", sessionId: "s1" } })).url).toBe("/#/sessions/s1");
  });
});

describe("Service Worker: verworfener Abruf ist kein Ausfall", () => {
  /** Lädt den echten Worker mit Attrappen und fragt seinen fetch-Handler nach `/api/fleet`. */
  function ask(error: unknown, aborted: boolean): Promise<Response> {
    const handlers = new Map<string, (event: unknown) => void>();
    const stored = new Response("{}", { headers: { "X-AncientVoid-Stored-At": "2026-12-20T08:00:00.000Z" } });
    const self = { addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn), location: { origin: "http://hub" } };
    const caches = { open: async () => ({ match: async () => stored }) };
    new Function("self", "caches", "fetch", sw)(self, caches, async () => {
      throw error;
    });
    let answer!: Promise<Response>;
    const abort = new AbortController();
    if (aborted) abort.abort();
    handlers.get("fetch")!({ request: { method: "GET", url: "http://hub/api/fleet", signal: abort.signal }, respondWith: (r: Promise<Response>) => (answer = r) });
    return answer;
  }

  it("bricht die Seite ab, kommt keine gespeicherte Antwort zurück", async () => {
    await expect(ask(new DOMException("aborted", "AbortError"), true)).rejects.toThrow("aborted");
  });

  it("fehlt das Netz, kommt der letzte Stand mit seiner Zeit (K10)", async () => {
    const res = await ask(new TypeError("Failed to fetch"), false);
    expect(res.headers.get("X-AncientVoid-Cached-At")).toBe("2026-12-20T08:00:00.000Z");
  });
});

describe("Service Worker: Tipp auf eine Meldung trifft die richtige App (EPIC-P128 T128.19)", () => {
  async function click(open: { url: string; focused?: boolean }[]) {
    const handlers = new Map<string, (event: unknown) => void>();
    const went: string[] = [];
    const wins = open.map((w) => ({ ...w, focus: async () => undefined, postMessage: () => undefined, navigate: async (to: string) => void went.push(`${w.url} -> ${to}`) }));
    const clients = { matchAll: async () => wins, openWindow: async (to: string) => void went.push(`neu -> ${to}`) };
    new Function("self", sw)({ addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn), location: { origin: "http://hub" }, clients });
    let done!: Promise<unknown>;
    handlers.get("notificationclick")!({ notification: { close: () => undefined, data: { url: "/#/sessions/a" } }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    return went;
  }
  it("ein weiterer Bildschirm behält seine Nummer, ein eigenes Fenster bleibt, was es ist", async () => {
    expect(await click([{ url: "http://hub/?window=1#/x" }, { url: "http://hub/?desk=2#/" }, { url: "http://hub/#/" }])).toEqual(["http://hub/#/ -> /#/sessions/a"]);
    expect(await click([{ url: "http://hub/#/" }, { url: "http://hub/?desk=2#/", focused: true }])).toEqual(["http://hub/?desk=2#/ -> /?desk=2#/sessions/a"]);
    expect(await click([{ url: "http://hub/?window=1#/x" }])).toEqual(["neu -> /#/sessions/a"]);
  });
});
