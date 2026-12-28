/**
 * EPIC-P110 T110.8: die Reiter des Netz-Cockpits. Die Übersicht ist die Seite selbst (`#/netz`); die anderen
 * stehen im Hash (ADR-0147, wie beim Medien-Hub) — der Standardreiter lässt die Adresse unbewegt.
 */
export const NETZ_TABS = ["hardware", "dienste", "backups", "datenorte", "traeume"] as const;
export type NetzTab = (typeof NETZ_TABS)[number];

export function isNetzTab(value: string): value is NetzTab {
  return (NETZ_TABS as readonly string[]).includes(value);
}
