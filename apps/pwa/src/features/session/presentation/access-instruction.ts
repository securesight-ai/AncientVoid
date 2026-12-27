/** Zweck und Anleitung des Zugangshinweises (Nutzerauftrag über Issue #171):
 * Die Karte nannte bisher nur Name und Pfad — wofür der Eintrag gut ist, stand
 * nirgends. Werte bleiben weiter draußen (ADR-0137), die Art des Zugangs war
 * schon immer im Ereignis und wird hier sichtbar. */
import type { AccessKind } from "@ancientvoid/contracts";
import { tSession } from "../i18n.ts";

/** Der Zweck in einem Wort — die Tür, die dieser Schlüssel öffnet; ohne
 * Erkennungsart (z. B. beim bloßen Geheimnis-Fund) gibt es keinen Zweck. */
export function accessPurposeLabel(access: AccessKind | undefined): string | null {
  switch (access) {
    case "api":
      return tSession("session.access_purpose_api");
    case "database":
      return tSession("session.access_purpose_database");
    case "ssh":
      return tSession("session.access_purpose_ssh");
    case "sudo":
      return tSession("session.access_purpose_sudo");
    default:
      return null;
  }
}

/** Der Auftrag für die neue Sitzung, die der Anleitungsknopf der Karte anstößt. */
export function accessInstructionPrompt(need: { name: string; path: string; access?: AccessKind }): string {
  if (need.name === "PRIVATE_KEY") return tSession("session.access_key_prompt");
  if (need.access === "sudo" || need.name === "SUDO_PASSWORD") return tSession("session.access_sudo_prompt");
  const purpose = accessPurposeLabel(need.access);
  return purpose
    ? tSession("session.access_ask_prompt", { name: need.name, path: need.path, purpose })
    : tSession("session.access_ask_prompt_bare", { name: need.name, path: need.path });
}
