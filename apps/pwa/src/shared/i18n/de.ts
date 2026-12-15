// EPIC-P61 (ADR-0101): Katalog Deutsch — Quelle der Wahrheit für die Schlüssel der
// gemeinsamen Texte (bereichspräfigiert). Bereichs-Dateien in de/ werden hier
// aggregiert; en/<bereich>.ts ist gegen diesen Katalog typgeprüft (Lücken = tsc-Fehler).
// EPIC-P112 T112.104: Feature-Texte liegen in features/<f>/i18n.ts, nicht mehr hier.
import { de as common } from "./de/common.ts";

export const de = {
  ...common,
} as const;
