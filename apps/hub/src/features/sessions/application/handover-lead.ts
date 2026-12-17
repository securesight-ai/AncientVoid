/**
 * EPIC-P117 T117.13 — der manuelle Führungswechsel an der Übergabe (ADR-0155 §4): Programm und
 * Port. Rein, kein I/O. Der fünf stufige Wechsel selbst ist T117.14.
 */
import type { LeadTarget, SessionRecord } from "@ancientvoid/contracts";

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

/** Was `execute` der Übergabe ausführt: P21 oder den Führungsweg. */
export type HandoverProgram = HandoverP21Input | HandoverLeadInput;

/** Der Wechsel aus ADR-0155 §4 — Vorbereiten, Ziel, Entschärfen, Verbuchen, Starten. Umsetzung: T117.14. */
export interface LeadMovePort {
  moveLead(sourceId: string, request: LeadMoveRequest, actor?: string): Promise<void>;
}

/** Der Hub hat keinen Wechsel gebunden: er sagt es laut (die Route antwortet 501), statt P21 zu spielen oder so zu tun, als wäre gewechselt. */
export class LeadMoveUnavailableError extends Error {
  constructor() {
    super("Führungswechsel noch nicht umgesetzt");
    this.name = "LeadMoveUnavailableError";
  }
}

/** Lauter Null-Port, bis T117.14 die Umsetzung bindet (ADR-0146 D9: abgeschaltet heißt hörbar, nie stilles No-op). */
export const unboundLeadMove: LeadMovePort = {
  moveLead: () => Promise.reject(new LeadMoveUnavailableError()),
};

/** Status, in denen ein Zug läuft — Quelle und Rückkehr-Ziel müssen daraus heraus sein. */
const ZUG_LÄUFT: ReadonlySet<SessionRecord["status"]> = new Set(["starting", "working", "waiting_approval"]);

/**
 * Warum eine Session nicht ruhig ist (ein Satz ohne Betreff); null = ruhig. Der laufende Zug steht
 * vor der Warteschlange, und er wird nie gestoppt, um die Übergabe durchzudrücken (ADR-0155 §4, Schritt 1).
 */
export function busyRefusal(status: SessionRecord["status"], queued: number): string | null {
  if (ZUG_LÄUFT.has(status)) {
    return `Die Session arbeitet noch (Status ${status}). Ein laufender Zug wird für die Übergabe nie gestoppt — warte das Zugende ab oder stoppe die Session selbst.`;
  }
  if (queued > 0) return `Die Warteschlange der Session ist nicht leer (${queued} vorgemerkt). Lösche oder sende die Vorgemerkten zuerst.`;
  return null;
}
