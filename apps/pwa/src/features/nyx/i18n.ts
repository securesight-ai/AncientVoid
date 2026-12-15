/**
 * Feature-Texte Nyx — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tNyx(key): Schlüssel geprüft vom Compiler. tNyxDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "nyx.answer_failed": "Antwort fehlgeschlagen",
  "nyx.approval.one": "Eine Freigabe wartet auf dich.",
  "nyx.approval.other": "{count} Freigaben warten auf dich.",
  "nyx.decide_in_session": "In der Session entscheiden",
  "nyx.help.one": "Eine Session braucht Hilfe.",
  "nyx.help.other": "{count} Sessions brauchen Hilfe.",
  "nyx.needs_passkey": "Braucht deinen Passkey.",
  "nyx.needs_reason": "Braucht eine Begründung.",
  "nyx.nothing_waits": "Nichts wartet auf dich.",
  "nyx.nyx": "Nyx",
  "nyx.offline": "Ich erreiche den Hub nicht.",
  "nyx.question.one": "Ein Agent hat eine Frage.",
  "nyx.question.other": "{count} Agenten haben Fragen.",
  "nyx.quiet": "Alles ruhig.",
  "nyx.working.one": "Eine Session arbeitet.",
  "nyx.working.other": "{count} Sessions arbeiten.",
} as const;

const en: Record<keyof typeof de, string> = {
  "nyx.answer_failed": "Answer failed",
  "nyx.approval.one": "One approval is waiting for you.",
  "nyx.approval.other": "{count} approvals are waiting for you.",
  "nyx.decide_in_session": "Decide in the session",
  "nyx.help.one": "A session needs help.",
  "nyx.help.other": "{count} sessions need help.",
  "nyx.needs_passkey": "Needs your passkey.",
  "nyx.needs_reason": "Needs a reason.",
  "nyx.nothing_waits": "Nothing is waiting for you.",
  "nyx.nyx": "Nyx",
  "nyx.offline": "I cannot reach the hub.",
  "nyx.question.one": "An agent has a question.",
  "nyx.question.other": "{count} agents have questions.",
  "nyx.quiet": "All quiet.",
  "nyx.working.one": "A session is working.",
  "nyx.working.other": "{count} sessions are working.",
};

const catalogs = { de, en };

export type NyxI18nKey = keyof typeof de;
export type NyxI18nPattern = `nyx.${string}`;

export function tNyx(key: NyxI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tNyxDynamic(key: NyxI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
