/**
 * EPIC-P109 T109.6: Tour-Signal zwischen Demo-Bündel und einbettender Seite (Echoes of the Void).
 *
 * Nach außen gehen nur **normalisierte Routen** und **Ereignisnamen**, nie Inhalte (PM109-4).
 * Ziele sind ausschließlich erlaubte Ursprünge: `postMessage(msg, origin)` stellt nur zu, wenn
 * das Elternfenster genau diesen Ursprung hat (AC-P109-4). Hinein darf nur „navigiere zu Route“.
 */

const TOUR_PROTOCOL = 1;
const SOURCE_OUT = "ancientvoid-demo";
const SOURCE_IN = "echoes-tour";

/** Ereignisse des Demo-Zustands, die eine Tour als „erreicht“ werten darf. */
export type DemoEvent =
  | "approval.decided"
  | "swarm.gate.answered"
  | "fabric.resumed"
  | "fabric.stopped"
  | "session.created"
  | "review.noted"
  | "message.sent";

export type TourOutMessage =
  | { source: typeof SOURCE_OUT; v: typeof TOUR_PROTOCOL; type: "ready"; version: string }
  | { source: typeof SOURCE_OUT; v: typeof TOUR_PROTOCOL; type: "route"; route: string }
  | { source: typeof SOURCE_OUT; v: typeof TOUR_PROTOCOL; type: "event"; name: DemoEvent };

type TourOutBody = { type: "ready"; version: string } | { type: "route"; route: string } | { type: "event"; name: DemoEvent };

export function tourMessage(body: TourOutBody): TourOutMessage {
  return { source: SOURCE_OUT, v: TOUR_PROTOCOL, ...body } as TourOutMessage;
}

const ID_LIKE = /^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{12,}|[A-Za-z0-9_-]*\d[A-Za-z0-9_-]{5,})$/i;
const WORD = /^[a-z][a-z0-9-]{0,30}$/;

/**
 * Route ohne Inhalt: IDs → `:id`, Host → `:host`, alles nach dem dritten Segment und jede
 * Query entfällt. `#/sessions/3985…/code/src/a.ts:L4` → `#/sessions/:id/code`.
 */
export function normalizeRoute(hash: string): string {
  const path = hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  const segs = path.split("/").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < segs.length && out.length < 3; i++) {
    const s = segs[i]!;
    if (out[out.length - 1] === "hosts") out.push(":host");
    else if (ID_LIKE.test(s)) out.push(":id");
    else if (WORD.test(s)) out.push(s);
    else break;
  }
  return `#/${out.join("/")}`;
}

/** Erlaubte Ursprünge der einbettenden Seite: immer der eigene, dazu konfigurierte (Komma-Liste). */
export function parentOrigins(self: string, configured: string | undefined): string[] {
  const extra = (configured ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(s));
  return [...new Set([self, ...extra])];
}

/** Eingehende Nachricht prüfen: nur erlaubter Ursprung, nur `navigate` auf eine schlichte Route. */
export function parseInbound(data: unknown, origin: string, allowed: readonly string[]): { route: string } | undefined {
  if (!allowed.includes(origin)) return undefined;
  if (!data || typeof data !== "object") return undefined;
  const m = data as { source?: unknown; v?: unknown; type?: unknown; route?: unknown };
  if (m.source !== SOURCE_IN || m.v !== TOUR_PROTOCOL || m.type !== "navigate" || typeof m.route !== "string") return undefined;
  return /^#\/[a-z0-9/-]{0,80}$/.test(m.route) ? { route: m.route } : undefined;
}
