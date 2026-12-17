import {
  SECOND_OPINION_FINAL,
  LeadCreated,
  LeadEvent,
  LeadMovedEvent,
  LeadMovingEvent,
  SecondOpinionLinkEvent,
  type LeadState,
  type NormalizedEvent,
  type SecondOpinionRequest,
  type SecondOpinionResult,
  type SecondOpinionState,
  type LeadTarget,
  type SessionRecord,
} from "@ancientvoid/contracts";

/**
 * EPIC-P117 T117.7 / ADR-0155 §1, §3, §4: was eine Session mit anderen verknüpft —
 * Zweitmeinungs-Aufträge und Führung — als reine Faltung über ihrem Journal (K7).
 * Alter Bestand ohne Verknüpfungs-Ereignisse führt sich selbst und hat keine Aufträge.
 *
 * Beide Faltungen nehmen Ereignisse in Journal-Reihenfolge (`seq` aufsteigend),
 * ändern ihren Eingang nie und liefern JSON-fähigen Zustand: ein Snapshot davon plus
 * der Rest des Stroms ergibt tief-gleich das ganze Replay. Was sie nicht lesen
 * können, wird gezählt, nie geworfen und nie still fallengelassen.
 */

/** Ein Auftrag, wie ihn die Quelle aus ihrem Journal kennt. */
export interface SecondOpinionLink {
  requestId: string;
  state: SecondOpinionState;
  /** Die Absicht vom vorbereiteten Ereignis; null = das Journal trägt sie nicht („unbekannt"). */
  request: SecondOpinionRequest | null;
  targetSessionId: string | null;
  result: SecondOpinionResult | null;
  reason: string | null;
  /** Ergebnisse, die nach dem Endzustand ankamen (PM117-6). */
  late: number;
}

export interface SecondOpinionProjection {
  /** Aufträge in der Reihenfolge ihres ersten Ereignisses. */
  readonly requests: readonly SecondOpinionLink[];
  /** Link-Ereignisse, deren Anfrage dieser Strom nicht kennt. */
  readonly unknown: number;
  /** Link-Ereignisse, die das Schema nicht bestehen — an dieser Stelle ist der Stand unklar. */
  readonly unreadable: number;
}

const FINAL: ReadonlySet<SecondOpinionState> = new Set(SECOND_OPINION_FINAL);
const SECOND_OPINION_PREFIX = "session.second_opinion";
const LEAD_PREFIX = "session.lead_";

export function createSecondOpinionState(): SecondOpinionProjection {
  return { requests: [], unknown: 0, unreadable: 0 };
}

export function foldSecondOpinions(state: SecondOpinionProjection, events: readonly NormalizedEvent[]): SecondOpinionProjection {
  const requests = [...state.requests];
  let { unknown, unreadable } = state;
  for (const event of events) {
    if (truncatedLink(event, SECOND_OPINION_PREFIX)) {
      unreadable += 1;
      continue;
    }
    const payload = event.payload;
    if (event.type !== "system" || typeof payload.kind !== "string" || !payload.kind.startsWith(SECOND_OPINION_PREFIX)) continue;
    const parsed = SecondOpinionLinkEvent.safeParse(payload);
    if (!parsed.success) {
      unreadable += 1;
      continue;
    }
    const link = parsed.data;
    // Am Ziel angekommen: der Auftrag gehört zur Quelle, hier entsteht keiner.
    if (link.kind === "session.second_opinion_in") continue;
    const index = requests.findIndex((r) => r.requestId === link.requestId);
    if (index < 0) {
      if (link.kind === "session.second_opinion_late" || link.state !== "vorbereitet") {
        unknown += 1;
        continue;
      }
      requests.push({ requestId: link.requestId, state: "vorbereitet", request: link.request ?? null, targetSessionId: null, result: null, reason: null, late: 0 });
      continue;
    }
    const current = requests[index]!;
    if (link.kind === "session.second_opinion_late") {
      requests[index] = { ...current, late: current.late + 1 };
      continue;
    }
    // Endzustände sind stabil: was danach kommt, ändert den Auftrag nicht mehr.
    if (FINAL.has(current.state)) continue;
    requests[index] = {
      ...current,
      // Eine wiederholte Absicht ergänzt höchstens die Angaben, nie den Zustand.
      state: link.state === "vorbereitet" ? current.state : link.state,
      request: current.request ?? link.request ?? null,
      targetSessionId: link.targetSessionId ?? current.targetSessionId,
      result: link.result ?? current.result,
      reason: link.reason ?? current.reason,
    };
  }
  return { requests, unknown, unreadable };
}

export function secondOpinionLinks(state: SecondOpinionProjection): readonly SecondOpinionLink[] {
  return state.requests;
}

export function unreadableLinks(state: SecondOpinionProjection): number {
  return state.unreadable;
}

export interface LeadProjection {
  readonly state: LeadState;
  /** Führungs-Ereignisse, die am Zustand nichts änderten — etwa eine zweite `lead_moving` oder ein Fehlschlag, obwohl nichts wechselt. */
  readonly ignored: number;
  /** Führungs-Ereignisse, die das Schema nicht bestehen — an dieser Stelle ist die Führung unklar. */
  readonly unreadable: number;
}

/** Jedes Ereignis benennt seinen Zielzustand selbst; ein Wechsel gilt immer, auch ohne die Vorstufe im Journal (gerissene Zeile). */
const NEXT_LEAD: Record<LeadEvent["kind"], LeadState> = {
  "session.lead_moving": "moving",
  "session.lead_moved": "moved",
  "session.lead_arrived": "leading",
  "session.lead_move_failed": "leading",
  "session.lead_reclaimed": "leading",
};

export function createLeadState(): LeadProjection {
  return { state: "leading", ignored: 0, unreadable: 0 };
}

export function foldLead(state: LeadProjection, events: readonly NormalizedEvent[]): LeadProjection {
  let { state: lead, ignored, unreadable } = state;
  for (const event of events) {
    if (truncatedLink(event, LEAD_PREFIX)) {
      unreadable += 1;
      continue;
    }
    if (event.type !== "system") continue;
    const payload = event.payload;
    const kind = payload.kind;
    // Ein frisch angelegtes Ziel trägt die Führung, der es gehört: gesperrt, bis sie ankommt.
    if (kind === "session.created" && payload.lead != null) {
      if (LeadCreated.safeParse(payload.lead).success) lead = "locked";
      else unreadable += 1;
      continue;
    }
    if (typeof kind !== "string" || !kind.startsWith(LEAD_PREFIX)) continue;
    const parsed = LeadEvent.safeParse(payload);
    if (!parsed.success) {
      unreadable += 1;
      continue;
    }
    const next = NEXT_LEAD[parsed.data.kind];
    if (next === lead) ignored += 1;
    else lead = next;
  }
  return { state: lead, ignored, unreadable };
}

/**
 * EPIC-P117 T117.14: die Führung als Stand am Laufzeitobjekt — `foldLead` dazu, was der Wechsel und
 * der Wächter über die Session wissen müssen. In-memory; die Wahrheit bleibt das Journal (K7).
 */
export interface LeadStand {
  readonly state: LeadState;
  readonly unreadable: number;
  /** Der letzte angemeldete Wechsel (`session.lead_moving`): Auftrag und Ziel; null = noch keiner. */
  readonly open: { requestId: string; target: LeadTarget } | null;
  /** Wohin diese Session die Führung abgegeben hat (`session.lead_moved.to`). */
  readonly movedTo: string | null;
  /** Als Ziel eines Wechsels angelegt: die Auftrags-ID aus `session.created.lead`; null = eine eigene Session. */
  readonly createdFor: string | null;
  /** EPIC-P117 T117.14: eine technische Session (ADR-0155 §3: `session.created.technical`, wie das Prädikat aus T117.4) — nach ihrem ersten Start nimmt sie nichts mehr an. Ein Ziel der Führung ist hier nicht technical: seine Sperre ist der Zustand `locked`, und die endet mit der Ankunft. */
  readonly technical: boolean;
  readonly launched: boolean;
}

export function createLeadStand(): LeadStand {
  return { state: "leading", unreadable: 0, open: null, movedTo: null, createdFor: null, technical: false, launched: false };
}

/** `isTargetOf(stand, sessionId)`: die Session ist das Ziel ihres eigenen offenen Auftrags — dann wechselt nicht sie, sondern ihre Quelle. */
export function isLeadTarget(stand: LeadStand, sessionId: string): boolean {
  const open = stand.open;
  return open !== null && (stand.createdFor === open.requestId || (open.target.kind === "existing" && open.target.sessionId === sessionId));
}

export function foldLeadStand(state: LeadStand, events: readonly NormalizedEvent[]): LeadStand {
  const lead = foldLead({ state: state.state, ignored: 0, unreadable: state.unreadable }, events);
  let { open, movedTo, createdFor, launched, technical } = state;
  for (const event of events) {
    if (event.type !== "system") continue;
    if (event.payload.kind === "session.started" || event.payload.kind === "session.continued") launched = true;
    if (event.payload.kind === "session.created" && event.payload.technical != null) technical = true;
    const moving = event.payload.kind === "session.lead_moving" ? LeadMovingEvent.safeParse(event.payload) : null;
    if (moving?.success) open = { requestId: moving.data.requestId, target: moving.data.target };
    const moved = event.payload.kind === "session.lead_moved" ? LeadMovedEvent.safeParse(event.payload) : null;
    if (moved?.success) movedTo = moved.data.to;
    if (event.payload.kind === "session.created" && createdFor === null) {
      const created = LeadCreated.safeParse(event.payload.lead);
      if (created.success) createdFor = created.data.requestId;
    }
  }
  return { state: lead.state, unreadable: lead.unreadable, open, movedTo, createdFor, technical, launched };
}

/**
 * Die Kette einer Session (ADR-0155 §4 „Führung“): alles, was über `handoverFrom` mit ihr verbunden
 * ist — in beide Richtungen und über Zwischenglieder, denn A→B→C ist eine Kette und die Rückkehr
 * C→A gehört dazu. Wer nicht dazugehört, ist fremd. Ein Kreis in `handoverFrom` wird einmal besucht.
 */
export function chainOf(
  sessionId: string,
  records: readonly Pick<SessionRecord, "id" | "handoverFrom">[],
): ReadonlySet<string> {
  const nachbarn = new Map<string, Set<string>>();
  const verbinde = (a: string, b: string) => {
    for (const [von, nach] of [
      [a, b],
      [b, a],
    ] as const) {
      const menge = nachbarn.get(von) ?? new Set<string>();
      menge.add(nach);
      nachbarn.set(von, menge);
    }
  };
  for (const record of records) {
    if (record.handoverFrom) verbinde(record.id, record.handoverFrom);
  }
  const kette = new Set<string>([sessionId]);
  const offen = [sessionId];
  for (let i = 0; i < offen.length; i++) {
    for (const nachbar of nachbarn.get(offen[i]!) ?? []) {
      if (kette.has(nachbar)) continue;
      kette.add(nachbar);
      offen.push(nachbar);
    }
  }
  return kette;
}

/**
 * K5 hat eine zu große Nutzlast durch Anker und Vorschau ersetzt — `kind` ist weg.
 * Die Vorschau zeigt noch, dass ein Ereignis dieser Familie verloren ging; die
 * Hub-Ausgabe setzt `kind` an den Anfang, sonst bleibt auch das unlesbar stumm.
 */
function truncatedLink(event: NormalizedEvent, prefix: string): boolean {
  const { truncated, preview } = event.payload;
  return event.type === "system" && event.blobRef !== null && truncated === true && typeof preview === "string" && preview.startsWith(`{"kind":"${prefix}`);
}
