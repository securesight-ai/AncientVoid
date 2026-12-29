/**
 * Feature-Texte Team — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tTeam(key): Schlüssel geprüft vom Compiler. tTeamDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "team.code_failed": "Code abgelehnt",
  "team.code_ok": "Code akzeptiert",
  "team.code_placeholder": "12345678",
  "team.confirm": "Bestätigen",
  "team.create_invite": "Einladung erzeugen",
  "team.invite_created": "Einladung bereit — Text an den Partner geben (nie als URL).",
  "team.invite_failed": "Einladung fehlgeschlagen",
  "team.invite_hint": "Text, Präfix avteam1., 10 Minuten, einmalig",
  "team.invite_text": "Einladungstext",
  "team.join": "Beitreten",
  "team.join_failed": "Beitritt abgelehnt",
  "team.join_invite": "Einladung einfügen",
  "team.join_placeholder": "avteam1.…",
  "team.joined": "Beigetreten — Code vorlesen, Partner tippt",
  "team.listen_off": "Team-Kopplung aus (team.listen fehlt in der Hub-Config).",
  "team.pairing_title": "Team-Kopplung",
  "team.read_aloud": "Vorlesen",
  "team.read_aloud_hint": "Anderen Kanal nutzen (Anruf); nie denselben Chat",
  "team.since": "Seit",
  "team.state": "Zustand",
  "team.trust_hint":
    "Die Kopplung zeigt das Vertrauen zwischen Hubs. VPN und laufende Sessions werden hier nicht geprüft.",
  "team.trusted": "Gekoppelte Hubs",
  "team.type_code": "Code tippen",
  "team.type_code_hint": "Acht Stellen, die der Partner vorliest",
} as const;

const en: Record<keyof typeof de, string> = {
  "team.code_failed": "Code rejected",
  "team.code_ok": "Code accepted",
  "team.code_placeholder": "12345678",
  "team.confirm": "Confirm",
  "team.create_invite": "Create invite",
  "team.invite_created": "Invite ready — share the text with your partner (never as a URL).",
  "team.invite_failed": "Invite failed",
  "team.invite_hint": "Text, prefix avteam1., 10 minutes, one use",
  "team.invite_text": "Invite text",
  "team.join": "Join",
  "team.join_failed": "Join rejected",
  "team.join_invite": "Paste invite",
  "team.join_placeholder": "avteam1.…",
  "team.joined": "Joined — read your code aloud; partner types it",
  "team.listen_off": "Team pairing off (team.listen missing from hub config).",
  "team.pairing_title": "Team pairing",
  "team.read_aloud": "Read aloud",
  "team.read_aloud_hint": "Use another channel (call); never the same chat",
  "team.since": "Since",
  "team.state": "State",
  "team.trust_hint":
    "Pairing shows trust between hubs. VPN connectivity and running sessions are not checked here.",
  "team.trusted": "Paired hubs",
  "team.type_code": "Type code",
  "team.type_code_hint": "Eight digits your partner reads aloud",
};

const catalogs = { de, en };

export type TeamI18nKey = keyof typeof de;
export type TeamI18nPattern = `team.${string}`;

export function tTeam(key: TeamI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tTeamDynamic(key: TeamI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
