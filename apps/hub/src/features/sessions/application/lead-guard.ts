/**
 * EPIC-P117 T117.14 — der Führungswächter (ADR-0155 §4 „Wächter“): eine Regel über dem gefalteten
 * Stand, aufgerufen an allen Prompt-Zustellorten und unmittelbar vor jedem `adapter.start` und
 * `adapter.steer(prompt)`. Sie liefert den Satz der Ablehnung oder null — nie ein stilles No-op.
 */
import type { Ack } from "@ancientvoid/contracts";
import type { LeadStand } from "../domain/session-links.ts";
import type { LiveSession, SteerMeta } from "../domain/session-state.ts";

export interface LeadGuardContext {
  /** Das Ziel des letzten Wechsels ist nicht (mehr) auffindbar — „Status unklar" (ADR-0155, Crashfälle Führung). */
  readonly targetMissing?: (sessionId: string) => boolean;
  /** Der Auftrag, dessen Schritt 5 gerade sein eigenes Ziel startet — nur er darf ein gesperrtes Ziel starten. */
  readonly leadLaunch?: string;
}

/** Der Wächter als Hafen einer Use-Case-Gruppe: `guard` liest den Stand (einmal je Laufzeitobjekt) und entscheidet; `refusal` entscheidet synchron über dem schon gelesenen Stand. */
export interface LeadGuard {
  guard(session: LiveSession, options?: LeadGuardContext): Promise<string | null>;
  refusal(session: LiveSession, options?: LeadGuardContext): string | null;
}

/** Der Wächter unmittelbar vor dem Adapter-Aufruf — davor lagen awaits, der Stand kann sich geändert haben: gesperrt heißt die Ablehnung, sonst läuft die Zustellung. */
export const unlessLocked = (locked: string | null, submit: () => Promise<Ack>): Promise<Ack> => (locked ? Promise.resolve<Ack>({ ok: false, detail: locked }) : submit());

/** Die Vollmacht aus den Steer-Metadaten — nur `leadLaunch` des Wechsels selbst, nie etwas von außen. */
export const launchContext = (meta: SteerMeta | undefined): LeadGuardContext => (meta?.leadLaunch === undefined ? {} : { leadLaunch: meta.leadLaunch });

const UNREAD = "Der Führungsstand dieser Session wurde noch nicht aus dem Verlauf gelesen — Prompt abgelehnt.";
const UNREADABLE = "Die Führung dieser Session ist unklar (unlesbare Führungs-Einträge im Verlauf) — Prompts sind gesperrt, bis der Stand geklärt ist.";
const MOVING = "Diese Session wechselt gerade ihre Führung — Prompts sind bis zum Abschluss der Übergabe gesperrt.";
// ADR-0155 §1: auch das Ziel einer Führung ist eine technische Session — deshalb gilt hier dieselbe Ablehnung wie für die Einmalwahl (T117.4).
const LOCKED = "Diese Session ist ein technisches Ziel und wartet auf die Ankunft ihrer Führung (lead_arrived) — Prompts sind bis dahin gesperrt.";
const TECHNICAL = "Diese Session ist ein technisches Ziel (Einmal-Session) — nach ihrem ersten Start nimmt sie keine Prompts, kein Resume und keine Reparatur an.";

/** Warum diese Session keinen Prompt annehmen darf; null = sie führt und darf. */
export function leadRefusal(lead: LeadStand | undefined, context: LeadGuardContext = {}): string | null {
  if (!lead) return UNREAD;
  if (lead.unreadable > 0) return UNREADABLE;
  // ADR-0155 §3: ein technisches Ziel nimmt nach der ersten Annahme nichts mehr an — so kann ein verlorener Schalter nie Werkzeuge freigeben.
  if (lead.technical && lead.launched) return TECHNICAL;
  switch (lead.state) {
    case "leading":
      return null;
    case "moving":
      // Schritt 5 des eigenen Auftrags: das Ziel ist angemeldet (`moving`), bis der Start gemeldet und die Führung angekommen ist.
      return context.leadLaunch !== undefined && lead.open?.requestId === context.leadLaunch ? null : MOVING;
    case "locked":
      return LOCKED;
    case "moved": {
      const to = lead.movedTo ?? "unbekannt";
      return context.targetMissing?.(to)
        ? `Status unklar: diese Session hat die Führung an Session ${to} abgegeben, das Ziel ist aber nicht auffindbar. Prompts sind gesperrt — lead: "reclaim" an dieser Session holt die Führung zurück.`
        : `Diese Session hat die Führung an Session ${to} abgegeben — Prompts gehören in die führende Session.`;
    }
  }
}
