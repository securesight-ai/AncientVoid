import { SECOND_OPINION_FINAL, type NormalizedEvent, type SecondOpinionRequest, type SessionRecord } from "@ancientvoid/contracts";
import { bezugText } from "./second-opinion-consent.ts";
import type { SecondOpinionLink, SecondOpinionProjection } from "./session-links.ts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Freigabe" und „Isolation": die Regeln, die vor
 * jeder Vorschau und erneut vor dem Versand gelten — rein, über Record und Journal.
 * Jede lehnt ab, bevor etwas journalisiert oder ein Ziel gestartet wird.
 */

/** `args.secondOpinion` ist intern: nur der Hub setzt es am technischen Ziel — von außen ist es kein Start. */
export function traegtInternenAufruf(args: unknown): boolean {
  return typeof args === "object" && args !== null && "secondOpinion" in args;
}

/**
 * Eine Zweitmeinung einer Zweitmeinung gibt es nicht. Ein technisches Ziel erkennt sich
 * an seiner Ankunft (`session.second_opinion_in`) oder an `session.created` mit
 * `technical: "second_opinion"` (ADR-0155 §3) — `handoverFrom` allein trennt es nicht von
 * einer gewöhnlichen Übergabe.
 */
export function istZweitmeinungsZiel(events: readonly NormalizedEvent[]): boolean {
  return events.some(
    (event) =>
      event.type === "system" &&
      (event.payload.kind === "session.second_opinion_in" || (event.payload.kind === "session.created" && event.payload.technical === "second_opinion")),
  );
}

/** Kontingent: ein gesetztes Budget, das die Quelle erreicht hat, trägt keine Zweitmeinung mehr. */
export function budgetErschoepft(record: Pick<SessionRecord, "budgetUsd" | "costUsd">): boolean {
  return record.budgetUsd !== null && record.costUsd >= record.budgetUsd;
}

const ENDE: ReadonlySet<string> = new Set<string>(SECOND_OPINION_FINAL);

/** Höchstens ein offener Auftrag je Quelle: `vorbereitet` oder `gestartet`, egal welcher Akteur. */
export function offenerAuftrag(state: SecondOpinionProjection): SecondOpinionLink | null {
  return state.requests.find((link) => !ENDE.has(link.state)) ?? null;
}

type OhneZeit = Omit<SecondOpinionRequest, "createdAt">;

/** Gleiche Absicht ohne Zeitstempel — was „unverändert" unter derselben `requestId` heißt. */
export function gleicheAbsicht(a: OhneZeit, b: OhneZeit): boolean {
  return (
    a.requestId === b.requestId &&
    a.sourceSessionId === b.sourceSessionId &&
    a.kind === b.kind &&
    bezugText(a.subject) === bezugText(b.subject) &&
    a.adapter === b.adapter &&
    a.model === b.model &&
    a.blind === b.blind &&
    a.contentHash === b.contentHash &&
    a.actor === b.actor
  );
}
