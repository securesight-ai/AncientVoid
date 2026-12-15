/**
 * Feature-Texte Status — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tStatus(key): Schlüssel geprüft vom Compiler. tStatusDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "status.blocked": "blockiert",
  "status.build_pending": "Build oder Neustart ausstehend — Stände weichen ab.",
  "status.build_unknown": "Build-Zuordnung noch unbekannt.",
  "status.built_unverified": "gebaut, unbelegt",
  "status.checkout_colon": "· Checkout:",
  "status.chip_agents": "Agenten",
  "status.chip_files": "Dateien",
  "status.chip_follow_up": "Folgeprompt",
  "status.chip_fork": "Abzweig",
  "status.chip_images": "Bilder",
  "status.chip_interrupt": "Anhalten",
  "status.chip_model": "Modellwahl",
  "status.chip_questions": "Rückfragen",
  "status.chip_skills": "Skills",
  "status.costs": "Kosten",
  "status.deployed_build": "Ausgelieferter Stand",
  "status.discovery": "Discovery",
  "status.harness": "Harness",
  "status.harness_inventory": "Harness-Inventar",
  "status.hub_colon": "Hub:",
  "status.inventory_unreachable": "Inventar nicht erreichbar",
  "status.missing": "fehlt",
  "status.no_credit": "kein Guthaben",
  "status.no_quota_signal": "Kein Kontingent-Signal",
  "status.not_installed": "nicht installiert",
  "status.occupied": "belegt",
  "status.pwa_colon": "· PWA:",
  "status.quota_no_report": "Kontingent: noch keine Meldung",
  "status.quota_prefix": "Kontingent:",
  "status.reasoning": "Reasoning",
  "status.resume": "Resume",
  "status.same_build": "Hub und Oberfläche sind auf demselben Stand.",
  "status.tool_gate_allowlist": "feste Tool-Liste, ohne Nachfrage",
  "status.tool_gate_bypass": "Tools laufen ungefragt",
  "status.tool_gate_native": "fragt pro Tool",
  "status.tool_gate_none": "keine Tools",
  "status.tool_gate_sandbox": "Tools in Sandbox, ohne Nachfrage",
  "status.unknown": "unbekannt",
  "status.version": "Version",
} as const;

const en: Record<keyof typeof de, string> = {
  "status.blocked": "blocked",
  "status.build_pending": "Build or restart pending — builds differ.",
  "status.build_unknown": "Build mapping not yet known.",
  "status.built_unverified": "built, unverified",
  "status.checkout_colon": "· Checkout:",
  "status.chip_agents": "Agents",
  "status.chip_files": "Files",
  "status.chip_follow_up": "Follow-up",
  "status.chip_fork": "Fork",
  "status.chip_images": "Images",
  "status.chip_interrupt": "Interrupt",
  "status.chip_model": "Model choice",
  "status.chip_questions": "Questions",
  "status.chip_skills": "Skills",
  "status.costs": "Costs",
  "status.deployed_build": "Deployed build",
  "status.discovery": "Discovery",
  "status.harness": "harness",
  "status.harness_inventory": "Harness inventory",
  "status.hub_colon": "Hub:",
  "status.inventory_unreachable": "Inventory unreachable",
  "status.missing": "missing",
  "status.no_credit": "no credit",
  "status.no_quota_signal": "No quota signal",
  "status.not_installed": "not installed",
  "status.occupied": "claimed",
  "status.pwa_colon": "· PWA:",
  "status.quota_no_report": "Quota: no report yet",
  "status.quota_prefix": "Quota:",
  "status.reasoning": "Reasoning",
  "status.resume": "Resume",
  "status.same_build": "Hub and UI are on the same build.",
  "status.tool_gate_allowlist": "fixed tool list, no prompt",
  "status.tool_gate_bypass": "Tools run without asking",
  "status.tool_gate_native": "asks per tool",
  "status.tool_gate_none": "no tools",
  "status.tool_gate_sandbox": "Tools in sandbox, no prompt",
  "status.unknown": "unknown",
  "status.version": "Version",
};

const catalogs = { de, en };

export type StatusI18nKey = keyof typeof de;
export type StatusI18nPattern = `status.${string}`;

export function tStatus(key: StatusI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tStatusDynamic(key: StatusI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
