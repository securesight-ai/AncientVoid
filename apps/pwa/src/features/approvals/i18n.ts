/**
 * Feature-Texte Approvals — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tApprovals(key): Schlüssel geprüft vom Compiler. tApprovalsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "approvals.allow": "Erlauben",
  "approvals.answered": "beantwortet",
  "approvals.approval_queue_unconfigured":
    "Freigabe-Warteschlange ist auf diesem Hub nicht konfiguriert.",
  "approvals.biometric_failed": "Biometrische Freigabe fehlgeschlagen",
  "approvals.confirmation": "Bestätigung",
  "approvals.decided_by": "entschieden von",
  "approvals.decision_failed": "Entscheidung fehlgeschlagen",
  "approvals.destructive_biometric": "destruktiv · Biometrie",
  "approvals.executed": "ausgeführt",
  "approvals.execution_uncertain": "Ausführung ungewiss",
  "approvals.expires_in": "läuft ab in",
  "approvals.key_hint": "· Taste 1–",
  "approvals.laya_colon": "Laya:",
  "approvals.look_closer": "genau hinsehen",
  "approvals.multiple_possible": "Mehrere möglich",
  "approvals.no_open": "keine offenen Freigaben",
  "approvals.no_question": "Der Harness hat keine beantwortbare Frage mitgeliefert.",
  "approvals.not_executed": "nicht ausgeführt",
  "approvals.older": "Älter",
  "approvals.one_answer": "Eine Antwort",
  "approvals.optional": "Optional",
  "approvals.own_answer": "Eigene Antwort",
  "approvals.own_answer_ph": "Eigene Antwort…",
  "approvals.own_answer_q": "Eigene Antwort auf „{q}“",
  "approvals.passkey_approve": "🔒 Mit Passkey freigeben",
  "approvals.passkey_missing":
    "Kein Passkey auf diesem Gerät für {host} registriert. Du kannst einen anlegen oder die Freigabe ausdrücklich ohne Passkey bestätigen.",
  "approvals.passkey_not_allowed":
    "Passkey für {host} wurde nicht eingerichtet. Der Vorgang wurde abgebrochen, blockiert oder dauerte zu lange. Prüfe die Bildschirmsperre und den Passkey-Anbieter und versuche es erneut.",
  "approvals.passkey_register": "Passkey registrieren",
  "approvals.passkey_unavailable":
    "Auf diesem Weg ist kein Passkey möglich (Hub ohne WebAuthn oder Adresse ohne Zugangsweg). Freigeben geht nur mit deiner ausdrücklichen Bestätigung.",
  "approvals.play": "Vorlesen",
  "approvals.play_offline": "Vorlesen (offline)",
  "approvals.play_setup": "Vorlesen (einrichten)",
  "approvals.reads_only": "liest nur",
  "approvals.reason_colon": "Begründung:",
  "approvals.reason_required_ph": "Begründung (Pflicht)…",
  "approvals.recently_decided": "Kürzlich entschieden",
  "approvals.risk_benign": "unauffällig",
  "approvals.risk_critical": "kritisch — Passkey",
  "approvals.risk_destructive": "zerstörerisch",
  "approvals.risk_outbound": "sendet nach außen",
  "approvals.signed": "· signiert",
  "approvals.source_rules": "Regeln",
  "approvals.source_stricter": "vorsichtshalber strenger",
  "approvals.still": "noch",
  "approvals.stop": "Stoppen",
  "approvals.truncated": "gekürzt",
  "approvals.truncated_title": "Text über der Grenze — wird sichtbar gekürzt vorgelesen",
  "approvals.waiting_for_you": "Wartet auf dich (",
  "approvals.wants_to_run": "möchte ausführen:",
  "approvals.will_execute": "wird ausgeführt",
  "approvals.without_passkey_body":
    "Du gibst diese Anfrage allein mit deinem Geräte-Token frei — ohne Passkey. Der Eintrag im Ereignisjournal sagt das. Freigegeben wird genau das:",
  "approvals.without_passkey_confirm": "Trotzdem freigeben",
  "approvals.without_passkey_title": "Ohne Passkey freigeben?",
  "approvals.writes_local": "schreibt lokal",
} as const;

const en: Record<keyof typeof de, string> = {
  "approvals.allow": "Allow",
  "approvals.answered": "answered",
  "approvals.approval_queue_unconfigured": "The approval queue is not configured on this hub.",
  "approvals.biometric_failed": "Biometric approval failed",
  "approvals.confirmation": "Confirmation",
  "approvals.decided_by": "decided by",
  "approvals.decision_failed": "Decision failed",
  "approvals.destructive_biometric": "destructive · biometric",
  "approvals.executed": "executed",
  "approvals.execution_uncertain": "execution uncertain",
  "approvals.expires_in": "expires in",
  "approvals.key_hint": "· key 1–",
  "approvals.laya_colon": "Laya:",
  "approvals.look_closer": "look closer",
  "approvals.multiple_possible": "Multiple answers possible",
  "approvals.no_open": "no open approvals",
  "approvals.no_question": "The harness did not include an answerable question.",
  "approvals.not_executed": "not executed",
  "approvals.older": "Older",
  "approvals.one_answer": "One answer",
  "approvals.optional": "Optional",
  "approvals.own_answer": "Own answer",
  "approvals.own_answer_ph": "Own answer…",
  "approvals.own_answer_q": "Own answer to “{q}”",
  "approvals.passkey_approve": "🔒 Approve with passkey",
  "approvals.passkey_missing":
    "No passkey registered for this device on {host}. Register one or explicitly confirm without a passkey.",
  "approvals.passkey_not_allowed":
    "Passkey setup for {host} did not finish. It was cancelled, blocked or timed out. Check your screen lock and passkey provider, then try again.",
  "approvals.passkey_register": "Register passkey",
  "approvals.passkey_unavailable":
    "No passkey is possible on this path (hub without WebAuthn, or address without access path). Approving only works with your explicit confirmation.",
  "approvals.play": "Read aloud",
  "approvals.play_offline": "Read aloud (offline)",
  "approvals.play_setup": "Read aloud (set up)",
  "approvals.reads_only": "reads only",
  "approvals.reason_colon": "Reason:",
  "approvals.reason_required_ph": "Reason (required)…",
  "approvals.recently_decided": "Recently decided",
  "approvals.risk_benign": "inconspicuous",
  "approvals.risk_critical": "critical — passkey",
  "approvals.risk_destructive": "destructive",
  "approvals.risk_outbound": "sends outbound",
  "approvals.signed": "· signed",
  "approvals.source_rules": "rules",
  "approvals.source_stricter": "stricter to be safe",
  "approvals.still": "still",
  "approvals.stop": "Stop",
  "approvals.truncated": "truncated",
  "approvals.truncated_title": "Text over the limit — read aloud visibly truncated",
  "approvals.waiting_for_you": "Waiting for you (",
  "approvals.wants_to_run": "wants to run:",
  "approvals.will_execute": "will execute",
  "approvals.without_passkey_body":
    "You approve this request with your device token alone — without a passkey. The entry in the event journal says so. This is exactly what gets approved:",
  "approvals.without_passkey_confirm": "Approve anyway",
  "approvals.without_passkey_title": "Approve without a passkey?",
  "approvals.writes_local": "writes locally",
};

const catalogs = { de, en };

export type ApprovalsI18nKey = keyof typeof de;
export type ApprovalsI18nPattern = `approvals.${string}`;

export function tApprovals(key: ApprovalsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tApprovalsDynamic(key: ApprovalsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
