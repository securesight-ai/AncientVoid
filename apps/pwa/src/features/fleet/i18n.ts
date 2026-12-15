/**
 * Feature-Texte Fleet — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tFleet(key): Schlüssel geprüft vom Compiler. tFleetDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "fleet.add_host": "Host hinzufügen — Adresse",
  "fleet.address_qr": "Adresse im QR-Code:",
  "fleet.cancel_scan": "Scannen abbrechen",
  "fleet.code_from_other": "Einladungscode vom anderen Hub",
  "fleet.code_placeholder": "ABCD-EFGH-JKLM",
  "fleet.connect_from_other": "Diesen Hub von einem anderen aus verbinden",
  "fleet.generate_code": "Einladungscode erzeugen",
  "fleet.onetime_until": "einmalig, gültig bis",
  "fleet.qr_failed":
    "QR-Code konnte nicht geladen werden — Code unten eintippen oder die Seite neu laden.",
  "fleet.qr_invitation": "QR-Code der Einladung",
  "fleet.really_remove": "Wirklich entfernen",
  "fleet.remove": "Entfernen",
  "fleet.tailnet_placeholder": "https://home-server.<tailnet>.ts.net",
  "fleet.this_hub": "Dieser Hub",
} as const;

const en: Record<keyof typeof de, string> = {
  "fleet.add_host": "Add host — address",
  "fleet.address_qr": "Address in QR code: ",
  "fleet.cancel_scan": "Cancel scan",
  "fleet.code_from_other": "Invitation code from the other hub",
  "fleet.code_placeholder": "ABCD-EFGH-JKLM",
  "fleet.connect_from_other": "Connect this hub from another",
  "fleet.generate_code": "Generate invitation code",
  "fleet.onetime_until": "one-time, valid until ",
  "fleet.qr_failed": "QR code could not be loaded — type the code below or reload the page.",
  "fleet.qr_invitation": "Invitation QR code",
  "fleet.really_remove": "Really remove",
  "fleet.remove": "Remove",
  "fleet.tailnet_placeholder": "https://home-server.<tailnet>.ts.net",
  "fleet.this_hub": "This hub",
};

const catalogs = { de, en };

export type FleetI18nKey = keyof typeof de;
export type FleetI18nPattern = `fleet.${string}`;

export function tFleet(key: FleetI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tFleetDynamic(key: FleetI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
