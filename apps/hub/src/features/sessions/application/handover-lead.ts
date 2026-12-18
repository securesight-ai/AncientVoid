/**
 * EPIC-P117 T117.13 — der manuelle Führungswechsel an der Übergabe (ADR-0155 §4): Programm,
 * Port und die reinen Regeln davor. Kein I/O. Der fünf stufige Wechsel selbst ist T117.14
 * (`handover-move.ts`), der Ausgleich nach einem Absturz `lead-recover.ts`.
 */
import type { LeadTarget, SessionRecord } from "@ancientvoid/contracts";
import type { LeadProjection } from "../domain/session-links.ts";

/** P21 (ADR-0039): neue Session am Ziel, die Quelle wird geparkt — die Form ohne `program`, wie bisher. */
export interface HandoverP21Input {
  /** Merkmal des Programms: P21 trägt keins — nur der Führungsweg trägt `"lead"`. */
  program?: undefined;
  adapter: string;
  model?: string | undefined;
  prompt: string;
}

/** Der Auftrag an den Port: Auftrags-ID, Ziel und der (bearbeitete) Übergabetext. */
export interface LeadMoveRequest {
  requestId: string;
  target: LeadTarget;
  prompt: string;
}

/** Der manuelle Weg (ADR-0155 §4 „Anlass"): `lead: true` mit Auftrags-ID — P21 verschiebt keine Führung, er schon. */
export interface HandoverLeadInput extends LeadMoveRequest {
  program: "lead";
}

/** EPIC-P117 T117.14: `lead: "reclaim"` — die Quelle holt die Führung zurück, weil keine Session der Kette führt. */
export interface HandoverReclaimInput {
  program: "reclaim";
}

/** Was `execute` der Übergabe ausführt: P21, den Führungsweg oder die Rückholung. */
export type HandoverProgram = HandoverP21Input | HandoverLeadInput | HandoverReclaimInput;

/** Der angekommene Wechsel: `to` ist die Session, die jetzt führt. */
export interface LeadMoveOutcome {
  requestId: string;
  from: string;
  target: LeadTarget;
  to: string;
  state: "arrived";
}

/** Die Rückholung: die Quelle führt wieder. */
export interface LeadReclaimOutcome {
  from: string;
  requestId: string;
  state: "reclaimed";
}

/** Der Wechsel aus ADR-0155 §4 — Vorbereiten, Ziel, Entschärfen, Verbuchen, Starten (Umsetzung: `LeadMove`). */
export interface LeadMovePort {
  /** Ein Port, der nur zählt, meldet nichts (`void`); die Umsetzung meldet den Ausgang. */
  moveLead(sourceId: string, request: LeadMoveRequest, actor?: string): Promise<void | LeadMoveOutcome>;
  /** EPIC-P117 T117.14: `lead: "reclaim"` an einer Quelle, deren Ziel nicht führt. */
  reclaim?(sourceId: string, actor?: string): Promise<LeadReclaimOutcome>;
  /** EPIC-P117 T117.14: an dieser Quelle (oder ihrem Ziel) läuft gerade ein Wechsel dieses Hublaufs. */
  isMoving?(sessionId: string): boolean;
}

/** Der Hub hat keinen Wechsel gebunden: er sagt es laut (die Route antwortet 501), statt P21 zu spielen oder so zu tun, als wäre gewechselt. */
export class LeadMoveUnavailableError extends Error {
  constructor() {
    super("Führungswechsel noch nicht umgesetzt");
    this.name = "LeadMoveUnavailableError";
  }
}

/**
 * 409 — die Quelle kann diesen Auftrag nicht annehmen: ein zweiter Wechsel läuft, dieselbe Auftrags-ID
 * trägt anderen Inhalt, die Quelle führt nicht, oder der Stand ist unklar und gesperrt.
 */
export class LeadMoveConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeadMoveConflictError";
  }
}

/** Sicherer Fehlschlag (ADR-0155 §4, Schritt 2 oder 5): die Quelle ist wieder frei, der Grund steht als `lead_move_failed` im Journal. */
export class LeadMoveFailedError extends Error {
  readonly reason: string;
  constructor(message: string, reason: string) {
    super(message);
    this.name = "LeadMoveFailedError";
    this.reason = reason;
  }
}

/**
 * EPIC-P117 T117.14: `SessionsOptions.leadMove === INTERNAL_LEAD_MOVE` wählt die Umsetzung im Feature —
 * die Composition bindet sie so. Ein eigener Port ersetzt sie (Tests); fehlt beides, bleibt es laut 501.
 */
export const INTERNAL_LEAD_MOVE = "internal" as const;

/** Lauter Null-Port, solange die Composition keinen Wechsel bindet (ADR-0146 D9: abgeschaltet heißt hörbar, nie stilles No-op). */
export const unboundLeadMove: LeadMovePort = {
  moveLead: () => Promise.reject(new LeadMoveUnavailableError()),
  reclaim: () => Promise.reject(new LeadMoveUnavailableError()),
};

/** Status, in denen ein Zug läuft — Quelle und Rückkehr-Ziel müssen daraus heraus sein. */
const ZUG_LÄUFT: ReadonlySet<SessionRecord["status"]> = new Set(["starting", "working", "waiting_approval"]);

/**
 * Warum eine Session nicht ruhig ist (`wer` nennt sie im Satz, z. B. „Die Quelle“); null = ruhig.
 * Der laufende Zug steht vor der Warteschlange, und er wird nie gestoppt, um die Übergabe
 * durchzudrücken (ADR-0155 §4, Schritt 1).
 */
export function busyRefusal(who: string, status: SessionRecord["status"], queued: number): string | null {
  if (ZUG_LÄUFT.has(status)) {
    return `${who} arbeitet noch (Status ${status}). Ein laufender Zug wird für die Übergabe nie gestoppt — warte das Zugende ab oder stoppe die Session selbst.`;
  }
  if (queued > 0) return `${who} hat eine nicht leere Warteschlange (${queued} vorgemerkt). Lösche oder sende die Vorgemerkten zuerst.`;
  return null;
}

/**
 * Warum eine Session als Rückkehr-Ziel nicht taugt (Satz über das Ziel); null = taugt.
 * ADR-0155 §4 „Ziel“: Die Rückkehr geht in eine abgegebene (`moved`) oder gesperrte (`locked`)
 * Session — nie in die gerade führende, nie in eine, die selbst gerade wechselt. Was die Faltung
 * nicht lesen konnte, macht den Stand unklar; dann wird gesperrt, nicht geraten.
 */
export function leadTargetRefusal(lead: LeadProjection): string | null {
  if (lead.unreadable > 0) return "hat eine unlesbare Führung im Verlauf — der Stand ist unklar";
  switch (lead.state) {
    case "leading":
      return "führt bereits selbst — die Rückkehr geht nie in die gerade führende Session";
    case "moving":
      return "wechselt gerade ihre eigene Führung";
    default:
      return null;
  }
}
