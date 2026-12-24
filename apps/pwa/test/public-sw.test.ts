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

describe("Service Worker: Push nicht doppelt zur offenen App (BUG-0223)", () => {
  it("der push-Handler prüft sichtbare Fenster, bevor er eine OS-Meldung zeigt", () => {
    // Ist ein App-Fenster sichtbar, übernimmt der In-App-Toast — die OS-Meldung
    // käme sonst auf demselben Gerät doppelt.
    expect(sw).toMatch(/addEventListener\("push"[\s\S]*?visibilityState[\s\S]*?showNotification/);
  });

  it("der Test-Push bleibt von der Sichtbarkeitsprüfung ausgenommen", () => {
    // Der Testknopf in den Einstellungen soll die OS-Auslieferung gerade dann
    // zeigen, wenn die App offen ist.
    expect(sw).toMatch(/data\.test[\s\S]*?visibilityState/);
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
