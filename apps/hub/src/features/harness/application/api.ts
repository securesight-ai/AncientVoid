/**
 * EPIC-P106 T106.44: oeffentliche Formen der harness-Flaeche (D2: application/api.ts,
 * nicht das Feature-Index). Der Adapterkatalog-Regisseur (`AdapterRegistry`) bleibt in
 * core/src/platform — er liegt dort neben dem Adapter-Lader (config.ts) und ist der
 * Erweiterungs-Punkt, den auch der Kern und seine Tests bauen (ADR-0020: platform unter modules).
 * Die Absagen (`refuseSpec`, `refuseSteer`) liegen in contracts: reine Politik ueber
 * Vertragsformen, die core und hub gleich brauchen — eine Kante core → hub waere abwaerts.
 */
export type { ProbeRunner } from "./inventory.ts";
export { nativeOpenCommand } from "./inventory.ts";
