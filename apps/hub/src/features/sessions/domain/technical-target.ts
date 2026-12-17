/**
 * EPIC-P117 T117.10 / ADR-0155 §1, §3, §4 — das technische Ziel als reine Regel: woran man es im
 * eigenen Journal erkennt (K7), was eine Einmal-Session ablehnt und welche `args` nur der Hub setzt.
 * Ein Prädikat für T117.4 (keine Einmalwahl), T117.9 (keine Zweitmeinung einer Zweitmeinung) und
 * jeden Zustellort (T117.10) — statt drei Erkennungen. Kein I/O, keine Uhr.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";
import type { LiveSession } from "./session-state.ts";
import { createLeadState, foldLead } from "./session-links.ts";

const TRUNCATED_CREATED = '{"kind":"session.created"';

/**
 * ADR-0155 §3: eine technische Einmal-Session — `session.created` trägt `technical` (jede Art; eine
 * unbekannte gilt ebenso, nie still als gewöhnlich), oder die Ankunft einer Zweitmeinung steht im
 * Journal. Sie nimmt genau einen Auftrag; danach lehnt jeder Zustellort ab.
 */
export function onceSession(events: readonly NormalizedEvent[]): boolean {
  return events.some((event) => {
    if (event.type !== "system") return false;
    const { payload } = event;
    if (payload.kind === "session.second_opinion_in") return true;
    if (payload.kind === "session.created") return payload.technical != null;
    // K5 hat die Nutzlast ersetzt: das Merkmal steht vorne im Ereignis, deshalb reicht der Vorschauteil.
    return payload.truncated === true && typeof payload.preview === "string" && payload.preview.startsWith(TRUNCATED_CREATED) && payload.preview.includes('"technical":');
  });
}

/**
 * ADR-0155 §3/§4: ein technisches Ziel nimmt keine Einmalwahl und ist keine Quelle einer Zweitmeinung —
 * die Einmal-Session oder ein Führungsziel, dem die Führung noch nicht angekommen ist.
 */
export function technicalTarget(events: readonly NormalizedEvent[]): boolean {
  return onceSession(events) || foldLead(createLeadState(), events).state === "locked";
}

export const TECHNICAL_TARGET_DETAILS = {
  /** An jedem Zustellort: Prompt, Resume, Reparatur. */
  einmalSession: "Diese Session ist ein technisches Ziel — sie nimmt genau einen Auftrag: kein weiterer Prompt, kein Resume und keine Reparatur (ADR-0155 §3).",
  /** Der Wiederanlauf nach einem Neustart bleibt aus. */
  wiederanlauf: "Automatische Fortsetzung nicht verfügbar — diese Session ist ein technisches Ziel und wird nie wieder angestoßen.",
} as const;

/**
 * Merkt das gelesene Merkmal an der Session — einmal gelesen gilt es (es steht in `session.created`),
 * auch `false`: eine gewöhnliche Session bleibt es. Für Zustellorte, die das Journal ohnehin lesen.
 */
export function noteOnceSession(session: LiveSession, events: readonly NormalizedEvent[]): boolean {
  session.technical ??= onceSession(events);
  return session.technical;
}

/** ADR-0155 §2/§3: diese Argumente setzt nur der Hub — auf dem Wieder-Öffnen-Weg der Einmalwahl oder beim Start des isolierten Ziels. */
const INTERNAL_SESSION_ARGS: readonly string[] = ["turnModel", "oneTurn", "secondOpinion"];

/**
 * Der Satz, mit dem ein Start oder ein steer abgelehnt wird, der interne `args` trägt; null = nichts
 * davon dabei. `erlaubt`: das eine Argument, das dieser Hub-Aufruf selbst setzen darf (T117.10).
 */
export function internalArgsRefusal(args: unknown, erlaubt?: (typeof INTERNAL_SESSION_ARGS)[number]): string | null {
  if (!args || typeof args !== "object") return null;
  const keys = INTERNAL_SESSION_ARGS.filter((key) => key !== erlaubt && key in (args as Record<string, unknown>));
  return keys.length === 0 ? null : `„${keys.join("“, „")}“ unter args sind interner Aufruf — das setzt nur der Hub selbst (ADR-0155).`;
}
