/**
 * EPIC-P109 T109.2: Demo-Hub im Browser — beantwortet /api-Anfragen aus der Aufnahme.
 * Rein (kein DOM, kein fetch): die Infrastruktur übersetzt Request/Response, die Regel lebt hier.
 *
 * Fail loud (AGENTS.md Regel 6): unbekannte Pfade und fremde Ursprünge bekommen
 * `501 demo_unavailable` und einen Warnhinweis — nie einen stillen Netzzugriff.
 */
import type { RecordedResponse, Recording } from "./recording.ts";
import type { DemoState } from "./state.ts";

export interface DemoAnswer {
  status: number;
  type: string;
  body: string;
  base64: boolean;
  /** Gesetzt, wenn die Demo die Anfrage nicht bedienen kann (für console.warn). */
  warn?: string;
}

/** Ergebnis der Weiche: von der Demo beantworten oder als gewöhnliche statische Datei laden. */
type DemoDecision = { kind: "answer"; answer: DemoAnswer } | { kind: "static" };

const unavailable = (warn: string): DemoAnswer => ({
  status: 501,
  type: "application/json",
  body: JSON.stringify({ error: "demo_unavailable" }),
  base64: false,
  warn,
});

const ISO = /"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z)"/g;

/** Verschiebt alle ISO-Zeitstempel um `deltaMs`, damit „vor 3 Minuten“ in der Demo stimmt. */
export function shiftTimestamps(body: string, deltaMs: number): string {
  if (!deltaMs) return body;
  return body.replace(ISO, (_, iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? `"${new Date(t + deltaMs).toISOString()}"` : `"${iso}"`;
  });
}

export interface DemoRouter {
  route(method: string, url: string, body?: string): DemoDecision;
  /** Aufgezeichnete Socket-Frames zu einem Pfad oder `undefined` (= in der Demo nicht verfügbar). */
  socketFrames(url: string): string[] | undefined;
}

/**
 * @param origin   Ursprung der Demo-Seite (`location.origin`); alles andere ist „fremd“.
 * @param now      Uhr der Demo (ms); Zeitstempel werden um `now - recordedAt` verschoben.
 * @param state    veränderlicher Demo-Zustand; hat Vorrang vor der Aufnahme und darf sie überlagern.
 */
export function createDemoRouter(recording: Recording, origin: string, now: () => number, state?: DemoState): DemoRouter {
  const exact = new Map<string, RecordedResponse>();
  const byPath = new Map<string, RecordedResponse>();
  for (const r of recording.responses) {
    exact.set(`${r.method} ${r.path}${r.query}`, r);
    const k = `${r.method} ${r.path}`;
    // Ohne Query-Treffer gilt die Antwort ohne Query, sonst die erste aufgezeichnete.
    if (!byPath.has(k) || r.query === "") byPath.set(k, r);
  }
  const recordedAt = Date.parse(recording.recordedAt);
  const delta = () => (Number.isFinite(recordedAt) ? now() - recordedAt : 0);

  const parse = (url: string): URL | undefined => {
    try {
      return new URL(url, origin);
    } catch {
      return undefined;
    }
  };

  return {
    route(method, url, body) {
      const u = parse(url);
      if (!u) return { kind: "answer", answer: unavailable(`ungültige URL: ${url}`) };
      if (u.origin !== origin) return { kind: "answer", answer: unavailable(`fremder Ursprung abgewiesen: ${u.origin}`) };
      if (!u.pathname.startsWith("/api/")) return { kind: "static" };
      const m = method.toUpperCase();
      // Socket-Tickets sind in der Demo bedeutungslos; die DemoSocket prüft sie nicht.
      if (m === "POST" && u.pathname.endsWith("-ticket")) {
        return { kind: "answer", answer: { status: 200, type: "application/json", body: JSON.stringify({ ticket: "demo" }), base64: false } };
      }
      const own = state?.handle(m, u.pathname, u.searchParams, body);
      if (own) return { kind: "answer", answer: { status: own.status, type: "application/json", body: JSON.stringify(own.body), base64: false } };
      const hit = exact.get(`${m} ${u.pathname}${u.search}`) ?? byPath.get(`${m} ${u.pathname}`);
      if (!hit) return { kind: "answer", answer: unavailable(`nicht aufgezeichnet: ${m} ${u.pathname}`) };
      const text = hit.base64 ? hit.body : shiftTimestamps(hit.body, delta());
      const overlay = hit.status === 200 && !hit.base64 && hit.type.startsWith("application/json")
        ? state?.overlay?.(m, u.pathname, text)
        : undefined;
      return { kind: "answer", answer: { status: hit.status, type: hit.type, body: overlay ?? text, base64: hit.base64 } };
    },
    socketFrames(url) {
      const u = parse(url.replace(/^ws/, "http"));
      if (!u || u.origin !== origin) return undefined;
      const frames = recording.sockets[u.pathname];
      if (frames) return frames.map((f) => shiftTimestamps(f, delta()));
      // T109.4: eine neu angelegte Demo-Session bekommt eine feste, aufgezeichnete Antwort —
      // keine erfundenen Agenten-Ausgaben, die wie echte Ergebnisse aussehen.
      const demo = /^\/api\/events\/(demo-session-\d+)\/tail$/.exec(u.pathname);
      if (demo) {
        return [JSON.stringify({ type: "events", sessionId: demo[1], events: [{ seq: 1, ts: new Date(now()).toISOString(), sessionId: demo[1], type: "system", summary: "Demo: nichts wird ausgeführt", payload: { kind: "demo.noop" } }] })];
      }
      return undefined;
    },
  };
}
