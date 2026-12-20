/**
 * Feature-Texte Fabric — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tFabric(key): Schlüssel geprüft vom Compiler. tFabricDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "fabric.blockers": "Blocker",
  "fabric.blockers_n": "{n} Blocker",
  "fabric.blockers_none": "keine",
  "fabric.budget_line":
    "Budget: Agenten={agents} Laufzeit={runtime}m · Rest {left}m / Reserve {reserve}m",
  "fabric.cancel": "Abbrechen",
  "fabric.cancel_q": "Projekt hart abbrechen? Cancel propagiert auf Tasks und Leases.",
  "fabric.capture_line": "Capture/Sync: {capture} · Sync {sync} · Entire {entire}",
  "fabric.dag": "DAG",
  "fabric.empty": "Noch keine Fabric-Projekte.",
  "fabric.evidence_line":
    "Evidence: {total} (bestanden {pass} / fehlgeschlagen {fail} / veraltet {stale})",
  "fabric.explain":
    "Sobald der Hub ein Fabric-Projekt verwaltet, erscheinen hier Aufgaben, Blocker und das verbleibende Zeitbudget.",
  "fabric.paused": "pausiert",
  "fabric.resume": "Fortsetzen",
  "fabric.stop": "Stop",
  "fabric.subtitle": "Projekt auswählen und Fortschritt prüfen",
  "fabric.title": "Fabric",
} as const;

const en: Record<keyof typeof de, string> = {
  "fabric.blockers": "Blockers",
  "fabric.blockers_n": "{n} blockers",
  "fabric.blockers_none": "none",
  "fabric.budget_line":
    "Budget: agents={agents} runtime={runtime}m · left {left}m / reserve {reserve}m",
  "fabric.cancel": "Cancel",
  "fabric.cancel_q": "Hard-cancel this project? Cancel propagates to tasks and leases.",
  "fabric.capture_line": "Capture/Sync: {capture} · sync {sync} · entire {entire}",
  "fabric.dag": "DAG",
  "fabric.empty": "No fabric projects yet.",
  "fabric.evidence_line": "Evidence: {total} (pass {pass} / fail {fail} / stale {stale})",
  "fabric.explain":
    "When the hub manages a Fabric project, its tasks, blockers and remaining time appear here.",
  "fabric.paused": "paused",
  "fabric.resume": "Resume",
  "fabric.stop": "Stop",
  "fabric.subtitle": "Select a project to inspect progress",
  "fabric.title": "Fabric",
};

const catalogs = { de, en };

export type FabricI18nKey = keyof typeof de;
export type FabricI18nPattern = `fabric.${string}`;

export function tFabric(key: FabricI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tFabricDynamic(key: FabricI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
